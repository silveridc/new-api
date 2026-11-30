package common

import (
	"context"
	"math"
	"runtime/debug"

	"github.com/bytedance/gopkg/util/gopool"
)

var relayGoPool gopool.Pool

func init() {
	// The default pool only prints a recovered panic through its own logger;
	// report those background panics and keep the local line.
	gopool.SetPanicHandler(func(ctx context.Context, i any) {
		CapturePanic(ctx, i, "goroutine_panic")
		// 本地日志用 SysLog:panic 已由 CapturePanic 以 fatal 级别上报,
		// SysError 会再产生一条重复事件。
		SysLog(LogText("panic in gopool.DefaultPool: %v\n%s", i, string(debug.Stack())))
	})
	relayGoPool = gopool.NewPool("gopool.RelayPool", math.MaxInt32, gopool.NewConfig())
	relayGoPool.SetPanicHandler(func(ctx context.Context, i any) {
		if stopChan, ok := ctx.Value("stop_chan").(chan bool); ok {
			SafeSendBool(stopChan, true)
		}
		CapturePanic(ctx, i, "goroutine_panic")
		SysLog(LogText("panic in gopool.RelayPool: %v", i))
	})
}

func RelayCtxGo(ctx context.Context, f func()) {
	relayGoPool.CtxGo(ctx, f)
}
