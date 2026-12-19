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
                await core.ExecuteScriptAsync("document.querySelector('[data-action=materials]').click()");
                for (int tries=0; tries<35; tries++) {
                    await Task.Delay(120);
                    if (await core.ExecuteScriptAsync("!!document.querySelector('.refGrid')") == "true") break;
                }
                var check = await core.ExecuteScriptAsync("({count:document.querySelectorAll('.refNo').length,external:document.querySelector('.refLinks a').href,step:document.querySelector('.refTask small').innerText,auto:!!document.querySelector('.refPick')})");
                File.WriteAllText(Path.Combine(Program.Data, "materials.txt"),check);
                if(check=="null") throw new InvalidOperationException("Study material view unavailable.");
                using (var file = File.Create(Path.Combine(Program.Data, "materials.png")))
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                if (worker.HasExited) throw new InvalidOperationException("Node.js exited before the screenshot.");
                Close();
            }
            catch (Exception ex) { StartupFailed(ex); }
        };
    }
}
#endif
