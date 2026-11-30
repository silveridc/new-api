package controller

import (
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// UpdateSelfAvatar accepts an image body rather than a client-supplied user ID
// or URL. MaxBytesReader bounds even chunked requests before image decoding.
func UpdateSelfAvatar(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, service.MaxAvatarUploadBytes)
	data, err := io.ReadAll(c.Request.Body)
	if err != nil {
		var limitError *http.MaxBytesError
		if errors.As(err, &limitError) {
			common.ApiErrorStatus(c, http.StatusRequestEntityTooLarge, common.NewMessage("Avatar files must be 10 MB or smaller."))
		} else {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Please choose a valid JPG, PNG or WebP image."))
		}
		return
	}
	avatar, err := service.NormalizeUserAvatar(data)
	if err != nil {
		key := "Please choose a valid JPG, PNG or WebP image."
		if errors.Is(err, service.ErrAvatarDimensions) {
			key = "Avatar images must not exceed 4096 pixels per side or 8 megapixels."
		}
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage(key))
		return
	}
	userID := c.GetInt("id")
	oldKey, err := model.GetUserAvatarKey(userID)
	if err != nil {
		common.ApiErrorT(c, "Failed to save avatar.")
		return
	}
	key, err := service.StoreUserAvatar(userID, avatar)
	if err != nil {
		common.ApiErrorT(c, "Failed to save avatar.")
		return
	}
	if err := model.UpdateUserAvatar(userID, key); err != nil {
		common.ApiErrorT(c, "Failed to save avatar.")
		return
	}
	if oldKey != "" && oldKey != key {
		_ = service.RemoveUserAvatarFile(userID, oldKey)
	}
	common.ApiSuccess(c, gin.H{"avatar": service.UserAvatarURL(userID, key)})
}

func DeleteSelfAvatar(c *gin.Context) {
	userID := c.GetInt("id")
	oldKey, err := model.GetUserAvatarKey(userID)
	if err != nil {
		common.ApiErrorT(c, "Failed to save avatar.")
		return
	}
	if err := model.UpdateUserAvatar(userID, ""); err != nil {
		common.ApiErrorT(c, "Failed to save avatar.")
		return
	}
	if oldKey != "" {
		_ = service.RemoveUserAvatarFile(userID, oldKey)
	}
	common.ApiSuccess(c, gin.H{"avatar": ""})
}

// GetUserAvatar serves a content-addressed image from persistent file storage.
func GetUserAvatar(c *gin.Context) {
	userID, err := strconv.Atoi(c.Param("user_id"))
	if err != nil {
		c.Status(http.StatusNotFound)
		return
	}
	key := c.Param("key")
	data, err := service.ReadUserAvatar(userID, key)
	if err != nil {
		c.Status(http.StatusNotFound)
		return
	}
	etag := `"` + key + `"`
	c.Header("ETag", etag)
	c.Header("Cache-Control", "public, max-age=86400")
	if c.GetHeader("If-None-Match") == etag {
		c.Status(http.StatusNotModified)
		return
	}
	c.Data(http.StatusOK, "image/jpeg", data)
}
