package common

import (
	"io/fs"
	"net/http"
	"os"

	"github.com/gin-contrib/static"
)

// Credit: https://github.com/gin-contrib/static/issues/19

type embedFileSystem struct {
	http.FileSystem
}

func (e *embedFileSystem) Exists(prefix string, path string) bool {
	file, err := e.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	info, err := file.Stat()
	// Directories are not build files. Let the web fallback reject them instead
	// of exposing listings or http.FileServer's trailing-slash redirects.
	return err == nil && !info.IsDir()
}

func (e *embedFileSystem) Open(name string) (http.File, error) {
	if name == "/" || e.FileSystem == nil {
		// The root page uses the index bytes with injected analytics.
		return nil, os.ErrNotExist
	}
	return e.FileSystem.Open(name)
}

// EmbedFolder accepts an embedded build or another immutable fs.FS. An absent
// build is an empty filesystem, so a missing optional frontend never panics.
func EmbedFolder(build fs.FS, targetPath string) static.ServeFileSystem {
	if build == nil {
		return &embedFileSystem{}
	}
	folder, err := fs.Sub(build, targetPath)
	if err != nil {
		return &embedFileSystem{}
	}
	return &embedFileSystem{FileSystem: http.FS(folder)}
}
