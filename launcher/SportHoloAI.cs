// SPDX-License-Identifier: GPL-3.0-or-later
// HOLO Sport Launcher - .NET Framework 4.8 WinForms (C# 5, biên dịch bằng csc có sẵn trong Windows).
// Nhiệm vụ: chạy máy chủ Node ẩn, chờ sẵn sàng, mở Microsoft Edge chế độ ứng dụng, biểu tượng khay hệ thống,
// thoát an toàn (sao lưu trước khi tắt), tự khởi động lại máy chủ khi bị lỗi.
// Số phiên bản: build.ps1 sinh AssemblyVersion.cs từ package.json.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("HOLO Sport")]
[assembly: AssemblyProduct("HOLO Sport")]
[assembly: AssemblyDescription("Quan ly san the thao - GPL-3.0-or-later")]
[assembly: AssemblyCopyright("HOLO Sport contributors - GPL-3.0-or-later")]

namespace SportHoloAI
{
    internal static class Program
    {
        public const string Name = "HOLO Sport";

        [STAThread]
        private static void Main(string[] args)
        {
            bool created;
            string installer = null;
            using (Mutex mutex = new Mutex(true, "Local\\SportHoloAI_Launcher", out created))
            {
                Paths paths = Paths.Resolve();
                if (!created)
                {
                    // Đã chạy: chỉ mở lại cửa sổ
                    int port = Paths.ReadPort(paths);
                    if (port > 0) Browser.Open(paths, port);
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                LauncherContext ctx = new LauncherContext(paths);
                Application.Run(ctx);
                GC.KeepAlive(mutex);
                installer = ctx.UpdateInstaller;
            }
            // Khóa đã nhả: bộ cài không còn thấy phần mềm đang chạy
            if (installer != null) RunInstaller(installer);
        }

        private static void RunInstaller(string file)
        {
            try
            {
                ProcessStartInfo si = new ProcessStartInfo(file);
                si.UseShellExecute = true;
                Process.Start(si);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không mở được bộ cài bản mới: " + ex.Message + "\n\nHOLO Sport sẽ mở lại bản đang dùng. Bạn có thể tải bộ cài từ trang phát hành.", "HOLO Sport", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Process.Start(Application.ExecutablePath);
            }
        }
    }

    internal sealed class Paths
    {
        public string AppDir;
        public string NodeExe;
        public string ServerJs;
        public string WebDir;
        public string DataDir;
        public string BrowserProfile;
        public bool Portable;

        public static Paths Resolve()
        {
            Paths p = new Paths();
            p.AppDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            p.NodeExe = Path.Combine(p.AppDir, "runtime\\node.exe");
            p.ServerJs = Path.Combine(p.AppDir, "server\\main.cjs");
            p.WebDir = Path.Combine(p.AppDir, "web");
            // Bản portable: có file portable.txt cạnh exe -> dữ liệu nằm trong thư mục ứng dụng
            p.Portable = File.Exists(Path.Combine(p.AppDir, "portable.txt"));
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            p.DataDir = p.Portable ? Path.Combine(p.AppDir, "data") : Path.Combine(local, "SportHoloAI\\data");
            p.BrowserProfile = p.Portable ? Path.Combine(p.AppDir, "browser-profile") : Path.Combine(local, "SportHoloAI\\browser");
            Directory.CreateDirectory(Path.Combine(p.DataDir, "logs"));
            return p;
        }

        public static int ReadPort(Paths p)
        {
            try
            {
                return int.Parse(File.ReadAllText(Path.Combine(p.DataDir, "server.port")).Trim());
            }
            catch
            {
                return 0;
            }
        }

        public static string ReadToken(Paths p)
        {
            try
            {
                return File.ReadAllText(Path.Combine(p.DataDir, "launcher.token")).Trim();
            }
            catch
            {
                return "";
            }
        }
    }

    internal static class Browser
    {
        public static string FindEdge()
        {
            string[] candidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft\\Edge\\Application\\msedge.exe"),
            };
            foreach (string c in candidates) if (File.Exists(c)) return c;
            try
            {
                using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe"))
                {
                    if (k != null)
                    {
                        string v = k.GetValue("") as string;
                        if (!string.IsNullOrEmpty(v) && File.Exists(v)) return v;
                    }
                }
            }
            catch { }
            return null;
        }

        public static Process Open(Paths p, int port)
        {
            string url = "http://127.0.0.1:" + port + "/";
            string edge = FindEdge();
            if (edge == null)
            {
                Process.Start(url);
                return null;
            }
            List<string> a = new List<string>();
            a.Add("--app=" + url);
            a.Add("--user-data-dir=\"" + p.BrowserProfile + "\"");
            a.Add("--no-first-run");
            a.Add("--no-default-browser-check");
            a.Add("--disable-features=Translate,msHubApps,msEdgeSidebarV2");
            a.Add("--start-maximized");
            ProcessStartInfo si = new ProcessStartInfo(edge, string.Join(" ", a.ToArray()));
            si.UseShellExecute = false;
            return Process.Start(si);
        }
    }

    internal sealed class LauncherContext : ApplicationContext
    {
        private readonly Paths paths;
        private readonly NotifyIcon tray;
        private readonly System.Windows.Forms.Timer startTimer;
        private Process node;
        private int port;
        private bool exiting;
        private readonly List<DateTime> crashes = new List<DateTime>();
        private StreamWriter nodeLog;
        private readonly SynchronizationContext ui;
        private Form splash;

        public LauncherContext(Paths p)
        {
            paths = p;
            ui = new WindowsFormsSynchronizationContext();
            SynchronizationContext.SetSynchronizationContext(ui);
            tray = new NotifyIcon();
            tray.Icon = LoadIcon();
            tray.Text = Program.Name;
            tray.Visible = true;
            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("Mở " + Program.Name, null, delegate { OpenApp(); });
            menu.Items.Add("Mở bằng trình duyệt", null, delegate { OpenInBrowser(); });
            menu.Items.Add("Sao chép địa chỉ", null, delegate { CopyAddress(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Sao lưu ngay", null, delegate { BackupNow(); });
            menu.Items.Add("Đặt lại mật khẩu", null, delegate { ResetPassword(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Mở thư mục dữ liệu", null, delegate { Process.Start("explorer.exe", "\"" + paths.DataDir + "\""); });
            menu.Items.Add("Mở thư mục sao lưu", null, delegate { OpenBackups(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Thoát " + Program.Name, null, delegate { Exit(); });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenApp(); };

            if (!File.Exists(paths.NodeExe) || !File.Exists(paths.ServerJs))
            {
                MessageBox.Show("Thiếu thành phần chạy (runtime\\node.exe hoặc server\\main.cjs). Hãy cài đặt lại " + Program.Name + ".", Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                tray.Visible = false;
                Environment.Exit(2);
            }

            ShowSplash();
            StartNode();
            startTimer = new System.Windows.Forms.Timer();
            startTimer.Interval = 300;
            DateTime started = DateTime.Now;
            startTimer.Tick += delegate
            {
                if (exiting) return;
                int prt = Paths.ReadPort(paths);
                if (prt > 0 && Ready(prt))
                {
                    startTimer.Stop();
                    port = prt;
                    CloseSplash();
                    OpenApp();
                    return;
                }
                if ((DateTime.Now - started).TotalSeconds > 45)
                {
                    startTimer.Stop();
                    CloseSplash();
                    MessageBox.Show("Không khởi động được máy chủ sau 45 giây.\nXem nhật ký tại:\n" + Path.Combine(paths.DataDir, "logs"), Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            };
            startTimer.Start();
        }

        private Icon LoadIcon()
        {
            try
            {
                return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                return SystemIcons.Application;
            }
        }

        private void ShowSplash()
        {
            splash = new Form();
            splash.FormBorderStyle = FormBorderStyle.None;
            splash.StartPosition = FormStartPosition.CenterScreen;
            splash.Size = new Size(360, 120);
            splash.BackColor = Color.FromArgb(79, 70, 229);
            splash.ShowInTaskbar = true;
            splash.Text = Program.Name;
            splash.Icon = tray.Icon;
            Label l = new Label();
            l.Text = Program.Name + "\nĐang khởi động…";
            l.ForeColor = Color.White;
            l.Font = new Font("Segoe UI", 13f, FontStyle.Bold);
            l.Dock = DockStyle.Fill;
            l.TextAlign = ContentAlignment.MiddleCenter;
            splash.Controls.Add(l);
            splash.Show();
        }

        private void CloseSplash()
        {
            if (splash != null)
            {
                splash.Close();
                splash.Dispose();
                splash = null;
            }
        }

        private void StartNode()
        {
            try { File.Delete(Path.Combine(paths.DataDir, "server.port")); } catch { }
            string logPath = Path.Combine(paths.DataDir, "logs\\launcher-node.log");
            if (nodeLog != null)
            {
                // Khởi động lại sau sự cố: đóng file log cũ trước khi mở lại
                lock (nodeLog) { try { nodeLog.Dispose(); } catch { } }
                nodeLog = null;
            }
            try
            {
                if (File.Exists(logPath) && new FileInfo(logPath).Length > 5 * 1024 * 1024) File.Delete(logPath);
                nodeLog = new StreamWriter(logPath, true, new UTF8Encoding(false));
                nodeLog.AutoFlush = true;
                nodeLog.WriteLine("==== " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " start");
            }
            catch { nodeLog = null; }

            ProcessStartInfo si = new ProcessStartInfo(paths.NodeExe, "\"" + paths.ServerJs + "\"");
            si.UseShellExecute = false;
            si.CreateNoWindow = true;
            si.WindowStyle = ProcessWindowStyle.Hidden;
            si.RedirectStandardOutput = true;
            si.RedirectStandardError = true;
            si.StandardOutputEncoding = Encoding.UTF8;
            si.StandardErrorEncoding = Encoding.UTF8;
            si.WorkingDirectory = paths.AppDir;
            si.EnvironmentVariables["SP_DATA_DIR"] = paths.DataDir;
            si.EnvironmentVariables["SP_WEB_DIR"] = paths.WebDir;
            if (!paths.Portable) si.EnvironmentVariables["SP_SELF_UPDATE"] = "1";
            si.EnvironmentVariables["NODE_ENV"] = "production";
            node = new Process();
            node.StartInfo = si;
            node.EnableRaisingEvents = true;
            node.OutputDataReceived += OnNodeOutput;
            node.ErrorDataReceived += OnNodeOutput;
            node.Exited += OnNodeExited;
            node.Start();
            node.BeginOutputReadLine();
            node.BeginErrorReadLine();
        }

        private void OnNodeOutput(object sender, DataReceivedEventArgs e)
        {
            StreamWriter w = nodeLog;
            if (e.Data == null || w == null) return;
            lock (w)
            {
                try { w.WriteLine(e.Data); } catch { }
            }
        }

        private void OnNodeExited(object sender, EventArgs e)
        {
            int code = 0;
            try { code = node.ExitCode; } catch { }
            ui.Post(delegate
            {
                if (exiting) return;
                if (code == 10 && QuitForUpdate()) return;
                if (code == 3)
                {
                    // Một máy chủ khác đang dùng cùng thư mục dữ liệu
                    int prt = Paths.ReadPort(paths);
                    if (prt > 0 && Ready(prt)) { port = prt; return; }
                }
                DateTime now = DateTime.Now;
                crashes.RemoveAll(delegate (DateTime t) { return (now - t).TotalMinutes > 5; });
                crashes.Add(now);
                if (crashes.Count > 3)
                {
                    MessageBox.Show("Máy chủ dừng bất thường nhiều lần. Dữ liệu đã lưu vẫn an toàn.\nHãy gửi thư mục nhật ký cho người hỗ trợ:\n" + Path.Combine(paths.DataDir, "logs"), Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
                tray.ShowBalloonTip(4000, Program.Name, "Máy chủ vừa dừng, đang tự khởi động lại…", ToolTipIcon.Warning);
                StartNode();
            }, null);
        }

        /// <summary>Bộ cài cần mở sau khi launcher thoát (null = thoát bình thường).</summary>
        public string UpdateInstaller;

        // Máy chủ đã tải, kiểm tra bộ cài mới và sao lưu xong (mã thoát 10): thoát để bộ cài ghi đè được.
        private bool QuitForUpdate()
        {
            try
            {
                string dir = Path.Combine(paths.DataDir, "updates");
                string name = File.ReadAllText(Path.Combine(dir, "ready.txt")).Trim();
                string file = Path.Combine(dir, name);
                if (!Regex.IsMatch(name, "^SportHoloAI-\\d+\\.\\d+\\.\\d+-Setup\\.exe$") || !File.Exists(file)) return false;
                UpdateInstaller = file;
            }
            catch
            {
                return false;
            }
            exiting = true;
            try { if (nodeLog != null) nodeLog.Dispose(); } catch { }
            tray.Visible = false;
            tray.Dispose();
            ExitThread();
            return true;
        }

        private static bool Ready(int prt)
        {
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + prt + "/api/v1/health");
                r.Timeout = 1500;
                r.Proxy = null;
                using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
                {
                    return res.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        private string Call(string path, int timeoutMs)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/v1/launcher/" + path);
            r.Method = "POST";
            r.Timeout = timeoutMs;
            r.Proxy = null;
            r.Headers["X-Launcher-Token"] = Paths.ReadToken(paths);
            r.ContentType = "application/json";
            byte[] body = Encoding.UTF8.GetBytes("{}");
            r.ContentLength = body.Length;
            using (Stream s = r.GetRequestStream()) s.Write(body, 0, body.Length);
            using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
            using (StreamReader sr = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private bool Starting()
        {
            if (port > 0) return false;
            tray.ShowBalloonTip(2000, Program.Name, "Đang khởi động, vui lòng chờ…", ToolTipIcon.Info);
            return true;
        }

        private void OpenApp()
        {
            if (Starting()) return;
            try
            {
                Browser.Open(paths, port);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không mở được trình duyệt: " + ex.Message, Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private string Address()
        {
            return "http://127.0.0.1:" + port + "/";
        }

        // Mở trong trình duyệt mặc định (Chrome, Edge…). Chỉ dùng được trên chính máy này.
        private void OpenInBrowser()
        {
            if (Starting()) return;
            try
            {
                ProcessStartInfo si = new ProcessStartInfo(Address());
                si.UseShellExecute = true;
                Process.Start(si);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không mở được trình duyệt: " + ex.Message + "\nHãy mở trình duyệt và gõ địa chỉ:\n" + Address(), Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void CopyAddress()
        {
            if (Starting()) return;
            try
            {
                Clipboard.SetText(Address());
                tray.ShowBalloonTip(3000, Program.Name, "Đã sao chép " + Address() + "\nDán vào thanh địa chỉ của trình duyệt trên máy này.", ToolTipIcon.Info);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không sao chép được: " + ex.Message + "\nĐịa chỉ: " + Address(), Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void OpenBackups()
        {
            string dir = Path.Combine(paths.DataDir, "backups");
            Directory.CreateDirectory(dir);
            Process.Start("explorer.exe", "\"" + dir + "\"");
        }

        private void BackupNow()
        {
            if (Starting()) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string msg;
                ToolTipIcon icon = ToolTipIcon.Info;
                try
                {
                    string r = Call("backup", 120000);
                    Match m = Regex.Match(r, "\"file\":\"([^\"]+)\"");
                    msg = m.Success ? "Đã sao lưu: " + m.Groups[1].Value : "Chưa có dữ liệu để sao lưu (chưa tạo tài khoản chủ).";
                }
                catch (Exception ex)
                {
                    msg = "Sao lưu lỗi: " + ex.Message;
                    icon = ToolTipIcon.Error;
                }
                ui.Post(delegate { tray.ShowBalloonTip(4000, Program.Name, msg, icon); }, null);
            });
        }

        // Chủ quên mật khẩu: đặt mật khẩu mới ngay trên máy này. Dữ liệu giữ nguyên.
        private bool resetOpen;
        private void ResetPassword()
        {
            if (resetOpen) return;
            if (port <= 0)
            {
                tray.ShowBalloonTip(2000, "HOLO Sport", "Đang khởi động, vui lòng chờ…", ToolTipIcon.Info);
                return;
            }
            resetOpen = true;
            try
            {
                List<string[]> accounts = new List<string[]>();
                foreach (string line in LocalApi("GET", "accounts", null).Split('\n'))
                {
                    string[] c = line.Split('\t');
                    if (c.Length == 2 && c[0].Length > 0) accounts.Add(c);
                }
                if (accounts.Count == 0)
                {
                    MessageBox.Show("Chưa có tài khoản nào. Hãy mở phần mềm để thiết lập lần đầu.", "HOLO Sport", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                using (ResetPasswordForm f = new ResetPasswordForm("HOLO Sport", tray.Icon, accounts, delegate (string user, string pass)
                {
                    LocalApi("POST", "reset-password", "{\"username\":" + JsonText(user) + ",\"password\":" + JsonText(pass) + "}");
                }))
                {
                    f.ShowDialog();
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Không đặt lại được mật khẩu: " + ex.Message, "HOLO Sport", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                resetOpen = false;
            }
        }

        private static string JsonText(string s)
        {
            StringBuilder b = new StringBuilder("\"");
            foreach (char c in s)
            {
                if (c < 32 || c > 126 || c == '"' || c == '\\') b.Append("\\u" + ((int)c).ToString("x4"));
                else b.Append(c);
            }
            return b.Append('"').ToString();
        }

        private string LocalApi(string method, string path, string json)
        {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/v1/launcher/" + path);
            r.Method = method;
            r.Timeout = 10000;
            r.Proxy = null;
            r.Headers["X-Launcher-Token"] = Paths.ReadToken(paths);
            try
            {
                if (json != null)
                {
                    byte[] body = Encoding.UTF8.GetBytes(json);
                    r.ContentType = "application/json";
                    r.ContentLength = body.Length;
                    using (Stream s = r.GetRequestStream()) s.Write(body, 0, body.Length);
                }
                using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
                using (StreamReader sr = new StreamReader(res.GetResponseStream(), Encoding.UTF8))
                {
                    return sr.ReadToEnd();
                }
            }
            catch (WebException ex)
            {
                if (ex.Response == null) throw;
                using (StreamReader sr = new StreamReader(ex.Response.GetResponseStream(), Encoding.UTF8))
                {
                    Match m = Regex.Match(sr.ReadToEnd(), "\"message\":\"([^\"]+)\"");
                    throw new Exception(m.Success ? m.Groups[1].Value : ex.Message);
                }
            }
        }

        private void Exit()
        {
            if (exiting) return;
            if (port > 0)
            {
                string text = "Thoát " + Program.Name + "? Dữ liệu sẽ được sao lưu trước khi tắt.";
                if (MessageBox.Show(text, "Thoát " + Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            }
            exiting = true;
            tray.ShowBalloonTip(2000, Program.Name, "Đang sao lưu và tắt…", ToolTipIcon.Info);
            try { if (port > 0) Call("shutdown", 90000); } catch { }
            try
            {
                if (node != null && !node.HasExited && !node.WaitForExit(15000)) node.Kill();
            }
            catch { }
            try { if (nodeLog != null) nodeLog.Dispose(); } catch { }
            tray.Visible = false;
            tray.Dispose();
            ExitThread();
        }
    }
    internal delegate void SavePassword(string username, string password);

    /// <summary>Hộp thoại đặt lại mật khẩu tài khoản chủ / quản trị.</summary>
    internal sealed class ResetPasswordForm : Form
    {
        private readonly ComboBox account = new ComboBox();
        private readonly TextBox pass = new TextBox();
        private readonly TextBox again = new TextBox();
        private readonly Label error = new Label();
        private readonly Button ok = new Button();
        private readonly List<string[]> accounts;
        private readonly string title;
        private readonly SavePassword save;

        public ResetPasswordForm(string appName, Icon icon, List<string[]> list, SavePassword onSave)
        {
            title = appName;
            accounts = list;
            save = onSave;
            SuspendLayout();
            AutoScaleDimensions = new SizeF(96f, 96f);
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9.75f);
            Text = "Đặt lại mật khẩu - " + appName;
            Icon = icon;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            TopMost = true;
            ClientSize = new Size(420, 356);

            Add(new Label(), "Đặt mật khẩu mới cho tài khoản chủ hoặc quản trị. Dữ liệu giữ nguyên, các thiết bị đang đăng nhập tài khoản này sẽ bị đăng xuất.", 16, 12, 388, 58);
            Add(new Label(), "Tên đăng nhập", 16, 74, 388, 20);
            Add(account, "", 16, 96, 388, 26);
            account.DropDownStyle = ComboBoxStyle.DropDownList;
            foreach (string[] a in accounts) account.Items.Add(a[0] + "  (" + a[1] + ")");
            account.SelectedIndex = 0;
            Add(new Label(), "Mật khẩu mới (ít nhất 8 ký tự)", 16, 130, 388, 20);
            Add(pass, "", 16, 152, 388, 26);
            Add(new Label(), "Nhập lại mật khẩu mới", 16, 186, 388, 20);
            Add(again, "", 16, 208, 388, 26);
            pass.UseSystemPasswordChar = true;
            again.UseSystemPasswordChar = true;
            pass.MaxLength = 128;
            again.MaxLength = 128;
            CheckBox show = new CheckBox();
            Add(show, "Hiện mật khẩu", 16, 240, 388, 24);
            show.CheckedChanged += delegate
            {
                pass.UseSystemPasswordChar = !show.Checked;
                again.UseSystemPasswordChar = !show.Checked;
            };
            error.ForeColor = Color.FromArgb(185, 28, 28);
            Add(error, "", 16, 268, 388, 38);
            Add(ok, "Đặt lại mật khẩu", 164, 312, 150, 32);
            ok.Click += delegate { Save(); };
            Button cancel = new Button();
            Add(cancel, "Đóng", 322, 312, 82, 32);
            cancel.DialogResult = DialogResult.Cancel;
            AcceptButton = ok;
            CancelButton = cancel;
            ResumeLayout(false);
            PerformLayout();
            Shown += delegate { Activate(); pass.Focus(); };
        }

        private void Add(Control c, string text, int x, int y, int w, int h)
        {
            c.Text = text;
            c.SetBounds(x, y, w, h);
            Controls.Add(c);
        }

        private void Save()
        {
            error.Text = "";
            if (pass.Text.Length < 8) { error.Text = "Mật khẩu mới phải có ít nhất 8 ký tự."; pass.Focus(); return; }
            if (pass.Text != again.Text) { error.Text = "Hai lần nhập mật khẩu không giống nhau."; again.Focus(); return; }
            string user = accounts[account.SelectedIndex][0];
            ok.Enabled = false;
            try
            {
                save(user, pass.Text);
            }
            catch (Exception ex)
            {
                error.Text = "Không đặt lại được: " + ex.Message;
                ok.Enabled = true;
                return;
            }
            MessageBox.Show(this, "Đã đặt lại mật khẩu cho tài khoản " + user + ".\nHãy đăng nhập bằng mật khẩu mới.", title, MessageBoxButtons.OK, MessageBoxIcon.Information);
            DialogResult = DialogResult.OK;
        }
    }
}
