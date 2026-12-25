// NamunaIQ.exe: the children's games without the internet. The page (one HTML file, kept inside this program) is written to
// the user's folder and opened in Edge or Chrome as an application window on the whole screen, with its own profile so that
// the players' results stay between runs. Nothing is installed and nothing is sent anywhere.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

static class NamunaIQ {
  [STAThread]
  static void Main() {
    try {
      string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NamunaIQ");
      Directory.CreateDirectory(dir);
      string page = Path.Combine(dir, "index.html");
      using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("index.html"))
      using (FileStream f = File.Create(page)) s.CopyTo(f);
      string url = new Uri(page).AbsoluteUri;
      string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "", pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "";
      string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      string[] browsers = {
        Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"), Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
        Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"), Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
        Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
      };
      foreach (string b in browsers) {
        if (!File.Exists(b)) continue;
        string args = "--app=\"" + url + "\" --start-fullscreen --no-first-run --no-default-browser-check --user-data-dir=\"" + Path.Combine(dir, "profile") + "\"";
        Process.Start(new ProcessStartInfo(b, args) { UseShellExecute = false });
        return;
      }
      Process.Start(url); // no Edge or Chrome: the default browser
    } catch (Exception e) {
      MessageBox.Show(e.Message, "Namuna IQ", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
  }
}
