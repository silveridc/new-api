package common

import (
	crand "crypto/rand"
	"math/big"
	"strings"
)

// GenerateTokenKey returns the stored key, without the wire-format sk- prefix.
// length includes that prefix and all fixed text in the format. Fixed text
// never counts toward the 128-bit minimum entropy of the random portion.
func GenerateTokenKey(format string, length int, charset string) (string, error) {
	if format == "" {
		format = "sk-{random}"
	}
	const placeholder = "{random}"
	literal := strings.ReplaceAll(format, placeholder, "")
	validFormat := len(format) <= 128 && strings.HasPrefix(format, "sk-") && strings.Count(format, placeholder) == 1
	for _, ch := range literal {
		if !(ch >= 'a' && ch <= 'z' || ch >= 'A' && ch <= 'Z' || ch >= '0' && ch <= '9' || ch == '-' || ch == '_') {
			validFormat = false
			break
		}
	}
	if !validFormat {
		return "", NewMessage("Use sk- followed by letters, digits, hyphens or underscores and exactly one {random} placeholder")
	}
	if length < 35 || length > 128 {
		return "", NewMessage("Total key length must be an integer between 35 and 128")
	}
	randomLength := length - len(literal)
	if randomLength < 32 {
		return "", NewMessage("The key must contain at least 32 random characters")
	}
	characters := keyChars
	switch charset {
	case "", "alphanumeric":
	case "hex":
		characters = "0123456789abcdef"
	default:
		return "", NewMessage("Key character set must be alphanumeric or hex")
	}
	random := make([]byte, randomLength)
	maxValue := big.NewInt(int64(len(characters)))
	for i := range random {
		n, err := crand.Int(crand.Reader, maxValue)
		if err != nil {
			return "", err
		}
		random[i] = characters[n.Int64()]
	}
	return strings.TrimPrefix(strings.Replace(format, placeholder, string(random), 1), "sk-"), nil
}
