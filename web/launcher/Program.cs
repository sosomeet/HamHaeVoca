using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

internal static class Program
{
    private const int Port = 8000;
    private const string Address = "http://127.0.0.1:8000/";
    private const string Host = "127.0.0.1:8000";
    private static readonly Encoding Utf8 = new UTF8Encoding(false);
    private static readonly string WebRoot = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web");
    private static readonly Dictionary<string, string> PublicFiles = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        { "/index.html", "text/html; charset=utf-8" },
        { "/app.js", "text/javascript; charset=utf-8" },
        { "/data.js", "text/javascript; charset=utf-8" },
        { "/flash-gestures.js", "text/javascript; charset=utf-8" },
        { "/styles.css", "text/css; charset=utf-8" }
    };
    private static readonly Dictionary<string, string> Assets = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { ".webp", "image/webp" }, { ".png", "image/png" }, { ".ico", "image/x-icon" },
        { ".jpg", "image/jpeg" }, { ".jpeg", "image/jpeg" }
    };
    private static readonly Dictionary<string, string> WordbookTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        { ".csv", "text/csv; charset=utf-8" },
        { ".tsv", "text/tab-separated-values; charset=utf-8" },
        { ".txt", "text/plain; charset=utf-8" }
    };

    private static int Main(string[] args)
    {
        Console.OutputEncoding = Utf8;
        bool openBrowser = Array.IndexOf(args, "--no-browser") < 0;
        if (!File.Exists(Path.Combine(WebRoot, "index.html")))
            return StartupError("실행 파일 옆에 web 폴더를 두세요.", openBrowser);

        var listener = new TcpListener(IPAddress.Loopback, Port);
        try
        {
            listener.ExclusiveAddressUse = true;
            listener.Start();
        }
        catch (SocketException error)
        {
            string message = error.SocketErrorCode == SocketError.AddressAlreadyInUse
                ? "8000번 포트를 사용 중입니다. 기존 서버를 종료한 뒤 다시 실행하세요."
                : "서버를 열 수 없습니다. " + error.Message;
            return StartupError(message, openBrowser);
        }

        Console.Title = "함해보카 웹 서버";
        Console.WriteLine("함해보카 웹 서버  " + Address);
        Console.WriteLine("서버를 종료하려면 Ctrl+C를 누르거나 이 창을 닫으세요.");
        Console.CancelKeyPress += (sender, eventArgs) =>
        {
            eventArgs.Cancel = true;
            listener.Stop();
        };
        if (openBrowser)
        {
            try { Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) { Console.WriteLine("브라우저에서 위 주소를 열어 주세요."); }
        }

        while (true)
        {
            TcpClient client;
            try { client = listener.AcceptTcpClient(); }
            catch (SocketException) { break; }
            catch (ObjectDisposedException) { break; }
            catch (InvalidOperationException) { break; }
            ThreadPool.QueueUserWorkItem(_ => Handle(client));
        }
        return 0;
    }

    private static int StartupError(string message, bool interactive)
    {
        Console.Error.WriteLine(message);
        if (interactive && !Console.IsInputRedirected)
        {
            Console.WriteLine("아무 키나 누르면 닫힙니다.");
            Console.ReadKey(true);
        }
        return 1;
    }

    private static void Handle(TcpClient client)
    {
        using (client)
        {
            try
            {
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 10000;
                NetworkStream stream = client.GetStream();
                var reader = new StreamReader(stream, Encoding.ASCII);
                int budget = 16384;
                string firstLine = ReadLine(reader, ref budget);
                if (firstLine == null) return;
                string[] request = firstLine.Split(' ');
                if (request.Length != 3 || (request[2] != "HTTP/1.1" && request[2] != "HTTP/1.0"))
                {
                    WriteStatus(stream, 400, "Bad Request", false);
                    return;
                }
                bool head = request[0] == "HEAD";
                string host = null;
                for (string line = ReadLine(reader, ref budget); line != ""; line = ReadLine(reader, ref budget))
                {
                    if (line == null) return;
                    if (line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase))
                    {
                        if (host != null) { WriteStatus(stream, 400, "Bad Request", head); return; }
                        host = line.Substring(5).Trim();
                    }
                }
                if (!String.Equals(host, Host, StringComparison.OrdinalIgnoreCase))
                {
                    WriteStatus(stream, 400, "Bad Request", head);
                    return;
                }
                if (request[0] != "GET" && !head)
                {
                    WriteBytes(stream, 405, "Method Not Allowed", "text/plain; charset=utf-8",
                        Utf8.GetBytes("Method Not Allowed"), false, "Allow: GET, HEAD\r\n");
                    return;
                }
                Serve(stream, request[1].Split('?')[0], head);
            }
            catch (IOException) { /* The request was interrupted or malformed. */ }
            catch (SocketException) { /* The client disconnected. */ }
            catch (UnauthorizedAccessException) { /* A local file became inaccessible. */ }
        }
    }

    private static string ReadLine(TextReader reader, ref int budget)
    {
        var line = new StringBuilder();
        while (--budget >= 0)
        {
            int value = reader.Read();
            if (value < 0) return null;
            if (value == '\n') return line.ToString().TrimEnd('\r');
            line.Append((char)value);
        }
        throw new InvalidDataException("Request headers are too long.");
    }

    private static void Serve(NetworkStream stream, string target, bool head)
    {
        string path = Uri.UnescapeDataString(target);
        if (path == "/") path = "/index.html";
        if (path == "/wordbooks/")
        {
            WriteBytes(stream, 200, "OK", "text/html; charset=utf-8", ListWordbooks(), head);
            return;
        }

        string mime;
        string file;
        if (PublicFiles.TryGetValue(path, out mime))
        {
            file = Path.Combine(WebRoot, path.Substring(1));
        }
        else if (TryResolveFile(path, "/assets/", Assets, out file, out mime) ||
                 TryResolveFile(path, "/wordbooks/", WordbookTypes, out file, out mime))
        {
            // File and content type were resolved from an allowed directory.
        }
        else
        {
            WriteStatus(stream, 404, "Not Found", head);
            return;
        }
        if (!IsRegularFile(file))
        {
            WriteStatus(stream, 404, "Not Found", head);
            return;
        }
        using (var content = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        {
            WriteHeaders(stream, 200, "OK", mime, content.Length, "");
            if (!head) content.CopyTo(stream);
        }
    }

    private static bool TryResolveFile(string path, string prefix, Dictionary<string, string> types,
        out string file, out string mime)
    {
        file = mime = null;
        if (!path.StartsWith(prefix, StringComparison.Ordinal)) return false;
        string name = path.Substring(prefix.Length);
        if (String.IsNullOrEmpty(name) || name.StartsWith(".") || name.StartsWith("~$") ||
            name.EndsWith(" ") || name.EndsWith(".") || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            !types.TryGetValue(Path.GetExtension(name), out mime)) return false;
        file = Path.Combine(WebRoot, prefix.Trim('/'), name);
        return true;
    }

    private static bool IsRegularFile(string file)
    {
        if (!File.Exists(file)) return false;
        var excluded = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint;
        return (File.GetAttributes(file) & excluded) == 0;
    }

    private static byte[] ListWordbooks()
    {
        var html = new StringBuilder("<!doctype html><html lang=\"ko\"><meta charset=\"utf-8\"><title>파일 단어장</title><ul>");
        string directory = Path.Combine(WebRoot, "wordbooks");
        if (Directory.Exists(directory))
        {
            string[] files = Directory.GetFiles(directory);
            Array.Sort(files, StringComparer.OrdinalIgnoreCase);
            foreach (string file in files)
            {
                string name = Path.GetFileName(file);
                if (!WordbookTypes.ContainsKey(Path.GetExtension(name)) || name.StartsWith(".") ||
                    name.StartsWith("~$") || !IsRegularFile(file)) continue;
                html.Append("<li><a href=\"").Append(Uri.EscapeDataString(name)).Append("\">")
                    .Append(WebUtility.HtmlEncode(name)).Append("</a></li>");
            }
        }
        return Utf8.GetBytes(html.Append("</ul></html>").ToString());
    }

    private static void WriteStatus(NetworkStream stream, int code, string status, bool head)
    {
        WriteBytes(stream, code, status, "text/plain; charset=utf-8", Utf8.GetBytes(status), head, "");
    }

    private static void WriteBytes(NetworkStream stream, int code, string status, string mime, byte[] bytes, bool head, string extra = "")
    {
        WriteHeaders(stream, code, status, mime, bytes.Length, extra);
        if (!head) stream.Write(bytes, 0, bytes.Length);
    }

    private static void WriteHeaders(NetworkStream stream, int code, string status, string mime, long length, string extra)
    {
        string text = "HTTP/1.1 " + code + " " + status +
            "\r\nContent-Type: " + mime +
            "\r\nContent-Length: " + length.ToString(CultureInfo.InvariantCulture) +
            "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n" + extra + "\r\n";
        byte[] header = Encoding.ASCII.GetBytes(text);
        stream.Write(header, 0, header.Length);
    }
}
