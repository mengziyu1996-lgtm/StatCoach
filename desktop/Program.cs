using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("StatCoach · 统计刷题")]
[assembly: AssemblyProduct("StatCoach")]
[assembly: AssemblyVersion("1.2.0.0")]

internal static class Program
{
    public static string Root;
    public static string Data;
    public const string Title = "StatCoach · 统计刷题";
#if STATCOACH_TEST
    const string Instance = @"Local\StatCoachWindow_B94AE325_Test";
#else
    const string Instance = @"Local\StatCoachWindow_B94AE325_1_2";
#endif
    [STAThread]
    public static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
#if STATCOACH_TEST
        Data = Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), "TestProfile");
#else
        Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StatCoach");
#endif
        try
        {
            bool own;
            using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, Instance, out own))
            {
                if (!own) { signal.Set(); return; }
                Directory.CreateDirectory(Data);
                Root = DeployFiles();
                AppDomain.CurrentDomain.AssemblyResolve += FindLibrary;
                Run(signal);
            }
        }
        catch(Exception ex) { ReportFailure(ex); }
    }

    public static void ReportFailure(Exception ex)
    {
        Environment.ExitCode = 1;
#if STATCOACH_TEST
        File.WriteAllText(Path.Combine(Data, "failure.txt"), ex.ToString());
#else
        MessageBox.Show("StatCoach 启动失败。请检查 Node.js 22.14 或更高版本、Microsoft Edge WebView2 和本机目录权限。\n" + ex.Message,
            Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
    }

    private static Assembly FindLibrary(object sender, ResolveEventArgs args)
    {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.WinForms" && name != "Microsoft.Web.WebView2.Core") return null;
        return Assembly.LoadFrom(Path.Combine(Root, name + ".dll"));
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(EventWaitHandle signal)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(Root);
        using (var window = new StatCoachWindow(signal)) Application.Run(window);
    }

    // Only entries in the embedded archive are loaded. Verify the payload
    // on every launch, restoring missing or damaged files from the executable.
    private static string DeployFiles()
    {
        using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("StatCoach.zip"))
        using (var sha = SHA256.Create())
        {
            string version = BitConverter.ToString(sha.ComputeHash(payload),0,10).Replace("-","");
            string root = Path.Combine(Data, "app", version);
            Directory.CreateDirectory(root);
            payload.Position = 0;
            using (var archive = new ZipArchive(payload, ZipArchiveMode.Read))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string path = Path.GetFullPath(Path.Combine(root, entry.FullName));
                    if (!path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Invalid package path");
                    if (entry.Name == "") continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    byte[] bytes;
                    using(var input = entry.Open())
                    using(var buf = new MemoryStream())
                    {
                        input.CopyTo(buf);
                        bytes = buf.ToArray();
                    }
                    if (File.Exists(path) && new FileInfo(path).Length == bytes.Length)
                    {
                        using(var file = File.OpenRead(path))
                            if (Convert.ToBase64String(sha.ComputeHash(file)) ==
                                Convert.ToBase64String(sha.ComputeHash(bytes))) continue;
                    }
                    File.WriteAllBytes(path, bytes);
                }
            }
            return root;
        }
    }
}

// The job contains the Node.js process and any CLI it launches, never WebView2.
// Closing the last handle cleans up even if Windows ends the app unexpectedly.
internal sealed class ProcessJob : IDisposable
{
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(IntPtr h, int type, IntPtr data, int size);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(IntPtr h, IntPtr process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    IntPtr handle;
    public void Attach(Process process)
    {
        handle=CreateJobObject(IntPtr.Zero,null);
        if(handle==IntPtr.Zero)return;
        // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION, BasicLimitInformation.LimitFlags.
        var data=new byte[144];
        Buffer.BlockCopy(BitConverter.GetBytes(0x2000),0,data,16,4);
        var pointer=Marshal.AllocHGlobal(data.Length);
        try
        {
            Marshal.Copy(data,0,pointer,data.Length);
            if(!SetInformationJobObject(handle,9,pointer,data.Length) ||
               !AssignProcessToJobObject(handle,process.Handle)) Dispose();
        }
        finally { Marshal.FreeHGlobal(pointer); }
    }
    public void Dispose()
    {
        if(handle!=IntPtr.Zero)CloseHandle(handle);
        handle=IntPtr.Zero;
    }
}

internal sealed partial class StatCoachWindow : Form
{
    const string Host = "statcoach.example";
    const string Home = "https://" + Host + "/index.html";
    private readonly WebView2 view = new WebView2();
    private readonly System.Windows.Forms.Timer wake = new System.Windows.Forms.Timer();
    private readonly ProcessJob job = new ProcessJob();
    private Process worker;
    private StreamWriter pipe;
    private bool shuttingDown;
    private static readonly Encoding Utf8 = new UTF8Encoding(false);
    public StatCoachWindow(EventWaitHandle signal)
    {
        Text=Program.Title;
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(246,246,240);
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.None;
        var area=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using(var g=Graphics.FromHwnd(IntPtr.Zero))scale=g.DpiX/96f;
        MinimumSize=new Size(Math.Min(area.Width,(int)(760*scale)),Math.Min(area.Height,(int)(570*scale)));
        Size=new Size(Math.Min(area.Width,(int)(1240*scale)),Math.Min(area.Height,(int)(855*scale)));
        if(area.Width<1140*scale || area.Height<780*scale) WindowState=FormWindowState.Maximized;
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        Controls.Add(view);
        wake.Interval=250;
        wake.Tick+=delegate {
            if(!signal.WaitOne(0))return;
            if(WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;
            Show(); Activate(); BringToFront();
        };
        wake.Start();
        Shown+=async delegate {
            try
            {
                StartWorker();
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Data,"profile"));
                if(shuttingDown)return;
                await view.EnsureCoreWebView2Async(env);
                if(shuttingDown)return;
                Configure(view.CoreWebView2);
            }
            catch(Exception ex) { StartupFailed(ex); }
        };
    }
    void StartupFailed(Exception ex)
    {
        if(shuttingDown)return;
        Program.ReportFailure(ex);
        Close();
    }
    static bool IsHome(string uri)
    {
        return uri == Home || (uri != null && uri.StartsWith(Home + "#", StringComparison.Ordinal));
    }
    private static readonly string[] StudySites={
        "books.jitsumu.co.jp", "www.toukei-kentei.jp", "www.datascientist.or.jp",
        "www.tokyo-tosho.co.jp", "gihyo.jp", "bellcurve.jp", "www.gakujutsu.co.jp",
        "www.yondemill.jp", "impress.tameshiyo.me", "book.impress.co.jp", "github.com"
    };
    private void Configure(CoreWebView2 core)
    {
        core.SetVirtualHostNameToFolderMapping(Host, Path.Combine(Program.Root,"public"),CoreWebView2HostResourceAccessKind.Deny);
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.AreDefaultContextMenusEnabled=false;
        core.Settings.IsStatusBarEnabled=false;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsPasswordAutosaveEnabled=false;
        core.Settings.IsGeneralAutofillEnabled=false;
        core.Settings.IsWebMessageEnabled=true;
        core.Settings.IsBuiltInErrorPageEnabled=false;
        core.NavigationStarting+=(s,e)=>{if(!IsHome(e.Uri))e.Cancel=true;};
        core.NewWindowRequested+=(s,e)=>{
            e.Handled=true;
            Uri url;
            if (!e.IsUserInitiated || !IsHome(core.Source) ||
                !Uri.TryCreate(e.Uri,UriKind.Absolute,out url) || url.Scheme!="https" ||
                !url.IsDefaultPort || url.UserInfo!="" || Array.IndexOf(StudySites,url.Host)<0) return;
            try { Process.Start(new ProcessStartInfo(url.AbsoluteUri){UseShellExecute=true}); }
            catch (System.ComponentModel.Win32Exception) {
                MessageBox.Show(this,"请在 Windows 设置默认浏览器后重试。","StatCoach");
            }
        };
        core.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
        core.WebMessageReceived+=(s,e)=>{
            if(!IsHome(e.Source)||!IsHome(core.Source))return;
            var json=e.WebMessageAsJson;
            if(json.Length>160000 || json.IndexOfAny(new char[]{'\r','\n'})>=0)return;
            try
            {
                if(pipe==null || worker.HasExited){SendUnavailable();return;}
                pipe.WriteLine(json);
            }
            catch(IOException){SendUnavailable();}
            catch(InvalidOperationException){SendUnavailable();}
        };
        core.NavigationCompleted+=(s,e)=>{
            if(!e.IsSuccess && e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                StartupFailed(new Exception(e.WebErrorStatus.ToString()));
        };
#if STATCOACH_TEST
        HookTests(core);
#endif
        core.Navigate(Home);
    }
    private void SendUnavailable()
    {
        if(!shuttingDown && view.CoreWebView2!=null && IsHome(view.CoreWebView2.Source))
            view.CoreWebView2.PostWebMessageAsJson("{\"offline\":true}");
    }
    private void Send(string line)
    {
        if(shuttingDown || !IsHandleCreated || IsDisposed)return;
        try
        {
            BeginInvoke((Action)delegate{
                if(shuttingDown || view.CoreWebView2==null || !IsHome(view.CoreWebView2.Source))return;
                if(line==null)SendUnavailable();
                else if(line.StartsWith("{") && line.Length<=4194304)
                    view.CoreWebView2.PostWebMessageAsJson(line);
            });
        }catch(InvalidOperationException){}
    }
    private void StartWorker()
    {
        string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
        if(!File.Exists(node))
        {
            node=null;
            foreach(string dir in (Environment.GetEnvironmentVariable("PATH")??"").Split(';'))
            {
                string path=dir.Trim().Trim('"');
                if(!Path.IsPathRooted(path))continue;
                var candidate=Path.Combine(path,"node.exe");
                if(File.Exists(candidate)){node=candidate;break;}
            }
        }
        if(node==null)throw new FileNotFoundException("找不到 node.exe，请先安装 Node.js 22.14 或更高版本。");
        var info=new ProcessStartInfo(node,"src/desktop.js") {
            WorkingDirectory=Program.Root,CreateNoWindow=true,UseShellExecute=false,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Utf8,StandardErrorEncoding=Utf8
        };
#if STATCOACH_TEST
        string progress = Path.Combine(Program.Data,"progress");
        Directory.CreateDirectory(progress);
        info.EnvironmentVariables["STATCOACH_HOME"]=progress;
#endif
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        info.EnvironmentVariables.Remove("NODE_PATH");
        worker=new Process();
        worker.StartInfo=info;
        worker.OutputDataReceived+=(s,e)=>Send(e.Data);
        worker.ErrorDataReceived+=delegate{}; // Never persist provider diagnostics or user text.
        worker.Start();
        job.Attach(worker);
        pipe=new StreamWriter(worker.StandardInput.BaseStream,Utf8){AutoFlush=true};
        worker.BeginOutputReadLine();
        worker.BeginErrorReadLine();
    }
    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        shuttingDown=true;
        wake.Dispose();
        try{if(pipe!=null)pipe.Close();}catch(IOException){}
        if(worker!=null){
            try{if(!worker.WaitForExit(350))worker.Kill();}catch{}
            worker.Dispose();
        }
        job.Dispose();
        view.Dispose();
        base.OnFormClosed(e);
    }
}
