package service

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/png"
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUserAvatarFileStorageRoundTrip(t *testing.T) {
	t.Setenv("AVATAR_STORAGE_PATH", t.TempDir())
	require.NoError(t, InitUserAvatarStorage())

	var source bytes.Buffer
	require.NoError(t, png.Encode(&source, image.NewRGBA(image.Rect(0, 0, 160, 120))))
	data, err := NormalizeUserAvatar(source.Bytes())
	require.NoError(t, err)

	key, err := StoreUserAvatar(42, data)
	require.NoError(t, err)
	assert.Equal(t, "/api/user/avatar/42/"+key, UserAvatarURL(42, key))

	stored, err := ReadUserAvatar(42, key)
	require.NoError(t, err)
	assert.Equal(t, data, stored)

	require.NoError(t, RemoveUserAvatarFile(42, key))
	_, err = ReadUserAvatar(42, key)
	assert.ErrorIs(t, err, os.ErrNotExist)
}

func TestDecodeLegacyUserAvatarDataURL(t *testing.T) {
	var source bytes.Buffer
	require.NoError(t, png.Encode(&source, image.NewRGBA(image.Rect(0, 0, 160, 120))))
	dataURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(source.Bytes())

	decoded, err := decodeLegacyUserAvatar(dataURL)
	require.NoError(t, err)
	assert.Equal(t, source.Bytes(), decoded)
	_, err = decodeLegacyUserAvatar("https://example.com/avatar.png")
	assert.ErrorIs(t, err, ErrInvalidAvatar)
}
