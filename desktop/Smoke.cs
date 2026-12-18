#if STATCOACH_TEST
using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

// Compiled only with -TestApp. Collect one snapshot of the initial page.
internal sealed partial class StatCoachWindow
{
    private void HookTests(CoreWebView2 core)
    {
        bool started = false;
        core.NavigationCompleted += async (s, e) => {
            if (started || !e.IsSuccess || !IsHome(core.Source)) return;
            started = true;
            try
            {
                await Task.Delay(3000);
                if (shuttingDown) return;
                using (var file = File.Create(Path.Combine(Program.Data, "home.png")))
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                string page = await core.ExecuteScriptAsync(@"({
                    title: document.title,
                    width: innerWidth, height: innerHeight,
                    pageWidth: document.documentElement.scrollWidth,
                    pageHeight: document.documentElement.scrollHeight,
                    text: document.body.innerText.slice(0, 2000)
                })");
                File.WriteAllText(Path.Combine(Program.Data, "result.txt"), page);
                if (worker.HasExited) throw new InvalidOperationException("Node.js exited before the screenshot.");
                Close();
            }
            catch (Exception ex) { StartupFailed(ex); }
        };
    }
}
#endif
