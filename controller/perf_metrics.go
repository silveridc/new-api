package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
)

func usablePerfMetricGroups(c *gin.Context) []string {
	userGroup := common.GetContextKeyString(c, constant.ContextKeyUserGroup)
	usableGroups := service.GetUserUsableGroups(userGroup)
	// A non-nil empty list restricts the metrics query to zero groups.
	groups := make([]string, 0, len(usableGroups))
	for group := range usableGroups {
		if group == "auto" || ratio_setting.ContainsGroupRatio(group) {
			groups = append(groups, group)
		}
	}
	return groups
}

func GetPerfMetricsSummary(c *gin.Context) {
	getPerfMetricsSummary(c, usablePerfMetricGroups(c))
}

func GetDashboardPerfMetricsSummary(c *gin.Context) {
	getPerfMetricsSummary(c, append(lo.Keys(ratio_setting.GetGroupRatioCopy()), "auto"))
}

// perfMetricTimeRange accepts an explicit closed interval of bucket timestamps.
// A supplied range takes precedence over hours; partial/ambiguous ranges must
// not silently fall back to the default window.
func perfMetricTimeRange(c *gin.Context) (*perfmetrics.TimeRange, error) {
	query := c.Request.URL.Query()
	starts, hasStart := query["start_timestamp"]
	ends, hasEnd := query["end_timestamp"]
	if !hasStart && !hasEnd {
		return nil, nil
	}
	if len(starts) != 1 || len(ends) != 1 {
		return nil, common.NewMessage("Invalid parameters")
	}
	start, startErr := strconv.ParseInt(starts[0], 10, 64)
	end, endErr := strconv.ParseInt(ends[0], 10, 64)
	if startErr != nil || endErr != nil {
		return nil, common.NewMessage("Invalid parameters")
	}
	timeRange := &perfmetrics.TimeRange{StartTimestamp: start, EndTimestamp: end}
	if err := timeRange.Validate(); err != nil {
		return nil, err
	}
	return timeRange, nil
}

func getPerfMetricsSummary(c *gin.Context, groups []string) {
	timeRange, err := perfMetricTimeRange(c)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	recentModels := c.QueryArray("recent_model")
	if len(recentModels) > perfmetrics.MaxRecentModels {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	result, err := perfmetrics.QuerySummary(perfmetrics.SummaryQueryParams{
		Hours:         hours,
		Range:         timeRange,
		AllowedGroups: groups,
		RecentModels:  recentModels,
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}

func GetPerfMetrics(c *gin.Context) {
	modelName := c.Query("model")
	if modelName == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "model is required",
		})
		return
	}

	timeRange, err := perfMetricTimeRange(c)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}

	hours := 24
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil {
			hours = parsed
		}
	}

	result, err := perfmetrics.Query(perfmetrics.QueryParams{
		Model:         modelName,
		Group:         c.Query("group"),
		Hours:         hours,
		Range:         timeRange,
		AllowedGroups: usablePerfMetricGroups(c),
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}
