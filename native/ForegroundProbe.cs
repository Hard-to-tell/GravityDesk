using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class ForegroundProbe
{
    private const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
    private const uint WINEVENT_OUTOFCONTEXT = 0x0000;
    private static readonly object OutputLock = new object();
    private static readonly WinEventDelegate ForegroundChanged = HandleForegroundChanged;
    private static string _lastFingerprint;

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Message
    {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X;
        public int Y;
        public uint Private;
    }

    private delegate void WinEventDelegate(
        IntPtr hook,
        uint eventType,
        IntPtr window,
        int objectId,
        int childId,
        uint eventThread,
        uint eventTime
    );

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern IntPtr GetShellWindow();

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr window, out Rect rect);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder className, int maximum);

    [DllImport("user32.dll")]
    private static extern IntPtr SetWinEventHook(
        uint eventMinimum,
        uint eventMaximum,
        IntPtr module,
        WinEventDelegate callback,
        uint processId,
        uint threadId,
        uint flags
    );

    [DllImport("user32.dll")]
    private static extern bool UnhookWinEvent(IntPtr hook);

    [DllImport("user32.dll")]
    private static extern int GetMessage(
        out Message message,
        IntPtr window,
        uint minimum,
        uint maximum
    );

    public static void Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        var hook = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            IntPtr.Zero,
            ForegroundChanged,
            0,
            0,
            WINEVENT_OUTOFCONTEXT
        );

        EmitForeground();
        var pollThread = new Thread(PollForeground) { IsBackground = true };
        pollThread.Start();

        if (hook == IntPtr.Zero)
        {
            while (true) Thread.Sleep(1000);
        }

        Message message;
        while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0)
        {
            // WinEvent callbacks are dispatched by this message loop.
        }
        UnhookWinEvent(hook);
    }

    private static void PollForeground()
    {
        while (true)
        {
            Thread.Sleep(500);
            EmitForeground();
        }
    }

    private static void HandleForegroundChanged(
        IntPtr hook,
        uint eventType,
        IntPtr window,
        int objectId,
        int childId,
        uint eventThread,
        uint eventTime
    )
    {
        EmitForeground();
    }

    private static void EmitForeground()
    {
        try
        {
            var window = GetForegroundWindow();
            uint processId = 0;
            var bounds = new Rect();
            var className = "";
            var kind = "unknown";

            if (window != IntPtr.Zero)
            {
                GetWindowThreadProcessId(window, out processId);
                GetWindowRect(window, out bounds);
                var classNameBuffer = new StringBuilder(256);
                GetClassName(window, classNameBuffer, classNameBuffer.Capacity);
                className = classNameBuffer.ToString();
                kind = Classify(window, className);
            }

            var fingerprint =
                window.ToInt64() + "|" +
                processId + "|" +
                kind + "|" +
                className + "|" +
                bounds.Left + "|" +
                bounds.Top + "|" +
                bounds.Right + "|" +
                bounds.Bottom;

            lock (OutputLock)
            {
                if (fingerprint == _lastFingerprint) return;
                _lastFingerprint = fingerprint;
                Console.WriteLine(
                    window.ToInt64() + "|" +
                    processId + "|" +
                    kind + "|" +
                    className + "|" +
                    bounds.Left + "|" +
                    bounds.Top + "|" +
                    (bounds.Right - bounds.Left) + "|" +
                    (bounds.Bottom - bounds.Top)
                );
                Console.Out.Flush();
            }
        }
        catch
        {
            // A transient inaccessible foreground window is ignored.
        }
    }

    private static string Classify(IntPtr window, string className)
    {
        if (
            window == GetShellWindow() ||
            className == "Progman" ||
            className == "WorkerW" ||
            className == "SHELLDLL_DefView"
        )
        {
            return "desktop";
        }

        if (
            className == "Shell_TrayWnd" ||
            className == "Shell_SecondaryTrayWnd" ||
            className == "DV2ControlHost" ||
            className == "MultitaskingViewFrame" ||
            className == "TopLevelWindowForOverflowXamlIsland" ||
            className == "XamlExplorerHostIslandWindow"
        )
        {
            return "system";
        }

        return "app";
    }
}
