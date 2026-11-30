package model

type LegacyUserAvatar struct {
	UserID  int
	DataURL string
}

func GetUserAvatarKey(userID int) (string, error) {
	var user User
	if err := DB.Select("id", "avatar").First(&user, userID).Error; err != nil {
		return "", err
	}
	return user.Avatar, nil
}

func GetLegacyUserAvatars() ([]LegacyUserAvatar, error) {
	var users []User
	if err := DB.Select("id", "avatar").Where("avatar LIKE ?", "data:image/%").Find(&users).Error; err != nil {
		return nil, err
	}
	avatars := make([]LegacyUserAvatar, 0, len(users))
	for _, user := range users {
		avatars = append(avatars, LegacyUserAvatar{UserID: user.Id, DataURL: user.Avatar})
	}
	return avatars, nil
}

// UpdateUserAvatar only changes the authenticated user's photo, never settings
// or authentication state. An empty avatar restores the initials fallback.
func UpdateUserAvatar(userID int, avatar string) error {
	result := DB.Model(&User{}).Where("id = ?", userID).UpdateColumn("avatar", avatar)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		// MySQL may report zero affected rows when restoring an empty avatar.
		var user User
		return DB.Select("id").First(&user, userID).Error
	}
	return nil
}
