package controller

import (
	"bytes"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUpdateSelfAvatarUploadLimit(t *testing.T) {
	// An invalid image at the limit reaches decoding; one byte more returns 413.
	for _, tc := range []struct {
		name   string
		size   int
		status int
	}{
		{"at limit", 10 * 1024 * 1024, http.StatusBadRequest},
		{"over limit", 10*1024*1024 + 1, http.StatusRequestEntityTooLarge},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodPut, "/api/user/self/avatar", bytes.NewReader(make([]byte, tc.size)))
			UpdateSelfAvatar(c)
			assert.Equal(t, tc.status, w.Code)
		})
	}
}

func TestAvatarNormalizationReturnsSmallSquareJPEG(t *testing.T) {
	var original bytes.Buffer
	require.NoError(t, png.Encode(&original, image.NewRGBA(image.Rect(0, 0, 256, 160))))
	avatar, err := service.NormalizeUserAvatar(original.Bytes())
	require.NoError(t, err)
	config, format, err := image.DecodeConfig(bytes.NewReader(avatar))
	require.NoError(t, err)
	assert.Equal(t, "jpeg", format)
	assert.Equal(t, 128, config.Width)
	assert.Equal(t, 128, config.Height)
}
