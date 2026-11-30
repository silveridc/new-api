package common

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestNormalizeUiVariant(t *testing.T) {
	for _, tc := range []struct{ input, want string }{
		{input: "classic", want: "classic"},
		{input: "next", want: "next"},
		{input: " NEXT ", want: "next"},
		{input: "Classic", want: "classic"},
		{input: "", want: ""},
		{input: "dashboard", want: ""},
	} {
		assert.Equal(t, tc.want, NormalizeUiVariant(tc.input), tc.input)
	}
}

func TestResolveUiVariantFollowsSystemDefault(t *testing.T) {
	previousDefault, previousAvailable := DefaultUiVariant, NextUIAvailable
	t.Cleanup(func() {
		DefaultUiVariant, NextUIAvailable = previousDefault, previousAvailable
	})

	// 新版产物不在二进制里时，即使系统默认是 next 也只能落到 classic。
	DefaultUiVariant, NextUIAvailable = "next", false
	assert.Equal(t, "classic", ResolveUiVariant())

	DefaultUiVariant, NextUIAvailable = "next", true
	assert.Equal(t, "next", ResolveUiVariant())

	DefaultUiVariant, NextUIAvailable = "classic", true
	assert.Equal(t, "classic", ResolveUiVariant())

	DefaultUiVariant, NextUIAvailable = "dashboard", true
	assert.Equal(t, "classic", ResolveUiVariant(), "系统默认非法时兜底 classic")
}
