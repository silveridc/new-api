package service

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/model"
	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const MaxAvatarUploadBytes = 10 * 1024 * 1024
const AvatarSize = 128
const maxStoredAvatarBytes = 256 * 1024

var ErrInvalidAvatar = errors.New("Please choose a valid JPG, PNG or WebP image.")
var ErrAvatarDimensions = errors.New("Avatar images must not exceed 4096 pixels per side or 8 megapixels.")

var avatarStorage struct {
	sync.RWMutex
	root string
}

// InitUserAvatarStorage prepares a durable directory. In Docker the default
// ./avatars path is inside the existing /data volume.
func InitUserAvatarStorage() error {
	root := strings.TrimSpace(os.Getenv("AVATAR_STORAGE_PATH"))
	if root == "" {
		root = "./avatars"
	}
	absoluteRoot, err := filepath.Abs(root)
	if err != nil {
		return fmt.Errorf("resolve avatar storage path: %w", err)
	}
	if err := os.MkdirAll(absoluteRoot, 0o750); err != nil {
		return fmt.Errorf("create avatar storage directory: %w", err)
	}
	avatarStorage.Lock()
	avatarStorage.root = absoluteRoot
	avatarStorage.Unlock()
	return nil
}

// NormalizeUserAvatar checks dimensions before allocating decoded pixels,
// crops centrally, and returns a small JPEG without source metadata.
func NormalizeUserAvatar(data []byte) ([]byte, error) {
	config, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "jpeg" && format != "png" && format != "webp") {
		return nil, ErrInvalidAvatar
	}
	if config.Width <= 0 || config.Height <= 0 || config.Width > 4096 || config.Height > 4096 || int64(config.Width)*int64(config.Height) > 8*1024*1024 {
		return nil, ErrAvatarDimensions
	}
	source, decodedFormat, err := image.Decode(bytes.NewReader(data))
	if err != nil || decodedFormat != format || source.Bounds().Dx() != config.Width || source.Bounds().Dy() != config.Height {
		return nil, ErrInvalidAvatar
	}
	bounds := source.Bounds()
	side := min(bounds.Dx(), bounds.Dy())
	left := bounds.Min.X + (bounds.Dx()-side)/2
	top := bounds.Min.Y + (bounds.Dy()-side)/2
	crop := image.Rect(left, top, left+side, top+side)
	target := image.NewRGBA(image.Rect(0, 0, AvatarSize, AvatarSize))
	draw.Draw(target, target.Bounds(), &image.Uniform{C: color.White}, image.Point{}, draw.Src)
	xdraw.CatmullRom.Scale(target, target.Bounds(), source, crop, draw.Over, nil)
	var output bytes.Buffer
	if err := jpeg.Encode(&output, target, &jpeg.Options{Quality: 85}); err != nil {
		return nil, ErrInvalidAvatar
	}
	return output.Bytes(), nil
}

// StoreUserAvatar writes immutable, content-addressed files and returns the
// SHA-256 key stored in users.avatar.
func StoreUserAvatar(userID int, data []byte) (string, error) {
	if userID <= 0 || len(data) == 0 || len(data) > maxStoredAvatarBytes {
		return "", ErrInvalidAvatar
	}
	root, err := userAvatarStorageRoot()
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(data)
	key := hex.EncodeToString(digest[:])
	directory := filepath.Join(root, strconv.Itoa(userID))
	if err := os.MkdirAll(directory, 0o750); err != nil {
		return "", fmt.Errorf("create user avatar directory: %w", err)
	}
	path := filepath.Join(directory, key+".jpg")
	if _, err := os.Stat(path); err == nil {
		return key, nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", fmt.Errorf("inspect existing avatar: %w", err)
	}

	temporary, err := os.CreateTemp(directory, ".avatar-*")
	if err != nil {
		return "", fmt.Errorf("create temporary avatar: %w", err)
	}
	temporaryPath := temporary.Name()
	defer func() { _ = os.Remove(temporaryPath) }()
	if _, err := temporary.Write(data); err != nil {
		_ = temporary.Close()
		return "", fmt.Errorf("write avatar: %w", err)
	}
	if err := temporary.Chmod(0o640); err != nil {
		_ = temporary.Close()
		return "", fmt.Errorf("set avatar permissions: %w", err)
	}
	if err := temporary.Sync(); err != nil {
		_ = temporary.Close()
		return "", fmt.Errorf("sync avatar: %w", err)
	}
	if err := temporary.Close(); err != nil {
		return "", fmt.Errorf("close avatar: %w", err)
	}
	if err := os.Rename(temporaryPath, path); err != nil {
		if _, statErr := os.Stat(path); statErr == nil {
			return key, nil
		}
		return "", fmt.Errorf("publish avatar: %w", err)
	}
	return key, nil
}

func ReadUserAvatar(userID int, key string) ([]byte, error) {
	path, err := userAvatarFilePath(userID, key)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(data) == 0 || len(data) > maxStoredAvatarBytes {
		return nil, ErrInvalidAvatar
	}
	digest := sha256.Sum256(data)
	if hex.EncodeToString(digest[:]) != key {
		return nil, ErrInvalidAvatar
	}
	return data, nil
}

func RemoveUserAvatarFile(userID int, key string) error {
	path, err := userAvatarFilePath(userID, key)
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func UserAvatarURL(userID int, key string) string {
	if userID <= 0 || !validUserAvatarKey(key) {
		return ""
	}
	return fmt.Sprintf("/api/user/avatar/%d/%s", userID, key)
}

// MigrateLegacyUserAvatars moves existing inline Data URLs out of the database.
// It runs before the HTTP server starts, leaving each row untouched on failure.
func MigrateLegacyUserAvatars() error {
	legacyAvatars, err := model.GetLegacyUserAvatars()
	if err != nil {
		return fmt.Errorf("list legacy user avatars: %w", err)
	}
	for _, legacy := range legacyAvatars {
		data, err := decodeLegacyUserAvatar(legacy.DataURL)
		if err != nil {
			return fmt.Errorf("decode legacy avatar for user %d: %w", legacy.UserID, err)
		}
		jpegData, err := NormalizeUserAvatar(data)
		if err != nil {
			return fmt.Errorf("normalize legacy avatar for user %d: %w", legacy.UserID, err)
		}
		key, err := StoreUserAvatar(legacy.UserID, jpegData)
		if err != nil {
			return fmt.Errorf("store legacy avatar for user %d: %w", legacy.UserID, err)
		}
		if err := model.UpdateUserAvatar(legacy.UserID, key); err != nil {
			return fmt.Errorf("update legacy avatar for user %d: %w", legacy.UserID, err)
		}
	}
	return nil
}

func decodeLegacyUserAvatar(dataURL string) ([]byte, error) {
	header, encoded, ok := strings.Cut(dataURL, ",")
	if !ok || !strings.HasPrefix(strings.ToLower(header), "data:image/") || !strings.HasSuffix(strings.ToLower(header), ";base64") {
		return nil, ErrInvalidAvatar
	}
	if len(encoded) > base64.StdEncoding.EncodedLen(MaxAvatarUploadBytes) {
		return nil, ErrInvalidAvatar
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(data) > MaxAvatarUploadBytes {
		return nil, ErrInvalidAvatar
	}
	return data, nil
}

func userAvatarStorageRoot() (string, error) {
	avatarStorage.RLock()
	root := avatarStorage.root
	avatarStorage.RUnlock()
	if root != "" {
		return root, nil
	}
	if err := InitUserAvatarStorage(); err != nil {
		return "", err
	}
	avatarStorage.RLock()
	root = avatarStorage.root
	avatarStorage.RUnlock()
	return root, nil
}

func userAvatarFilePath(userID int, key string) (string, error) {
	if userID <= 0 || !validUserAvatarKey(key) {
		return "", ErrInvalidAvatar
	}
	root, err := userAvatarStorageRoot()
	if err != nil {
		return "", err
	}
	return filepath.Join(root, strconv.Itoa(userID), key+".jpg"), nil
}

func validUserAvatarKey(key string) bool {
	if len(key) != sha256.Size*2 {
		return false
	}
	_, err := hex.DecodeString(key)
	return err == nil && key == strings.ToLower(key)
}
