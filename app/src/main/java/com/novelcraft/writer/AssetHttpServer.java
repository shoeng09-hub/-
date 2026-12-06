package com.novelcraft.writer;

import android.content.Context;
import android.content.res.AssetManager;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * 极小的本地 HTTP 服务器：把 app assets/world/ 里的 Aurora3D 页面提供给 WebView。
 * 只监听 127.0.0.1，随机端口，不暴露到局域网。
 */
public final class AssetHttpServer {

    private static final String TAG = "AssetHttpServer";
    private final AssetManager assets;
    private final String assetRoot;
    private final java.util.concurrent.ConcurrentHashMap<String, byte[]> dynamicFiles =
            new java.util.concurrent.ConcurrentHashMap<>();
    private ServerSocket serverSocket;
    private Thread acceptThread;
    private volatile boolean running = false;

    public AssetHttpServer(Context context, String assetRoot) {
        this.assets = context.getApplicationContext().getAssets();
        this.assetRoot = assetRoot == null ? "" : assetRoot.replaceAll("/+$", "");
    }

    public synchronized void start() throws IOException {
        if (running) return;
        ServerSocket socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0));
        serverSocket = socket;
        running = true;
        acceptThread = new Thread(this::acceptLoop, "world-asset-http");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    /** 注册一个运行期生成的文件（例如把当前世界 JSON 传给 world-loader）。 */
    public void putDynamicFile(String path, byte[] data) {
        if (path == null) return;
        while (path.startsWith("/")) path = path.substring(1);
        if (data == null) dynamicFiles.remove(path);
        else dynamicFiles.put(path, data);
    }

    public String getUrl() {
        ServerSocket socket = serverSocket;
        if (socket == null || socket.isClosed()) return "";
        return "http://127.0.0.1:" + socket.getLocalPort() + "/";
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
            serverSocket = null;
        }
        acceptThread = null;
    }

    private void acceptLoop() {
        ServerSocket server = serverSocket;
        while (running && server != null) {
            try {
                final Socket socket = server.accept();
                Thread worker = new Thread(() -> handle(socket), "world-asset-http-conn");
                worker.setDaemon(true);
                worker.start();
            } catch (IOException e) {
                if (running) Log.w(TAG, "accept failed", e);
                if (!running) break;
            }
        }
    }

    private void handle(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(5000);
            InputStream in = s.getInputStream();
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;

            // 读掉请求头
            String line;
            while ((line = readLine(in)) != null && !line.isEmpty()) {
                if (line.length() > 8192) break;
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2 || !"GET".equalsIgnoreCase(parts[0])) {
                writeResponse(s.getOutputStream(), 405, "text/plain; charset=utf-8",
                        "Method Not Allowed".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String path = parts[1];
            int query = path.indexOf('?');
            if (query >= 0) path = path.substring(0, query);
            path = URLDecoder.decode(path, "UTF-8");
            if (path.contains("..")) {
                writeResponse(s.getOutputStream(), 400, "text/plain; charset=utf-8",
                        "Bad Request".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (path.equals("/") || path.isEmpty()) path = "/world.html";
            while (path.startsWith("/")) path = path.substring(1);
            if (path.endsWith("/")) path += "index.html";

            byte[] dynamic = dynamicFiles.get(path);
            if (dynamic != null) {
                writeResponse(s.getOutputStream(), 200, mimeType(path), dynamic);
                return;
            }

            String assetPath = assetRoot.isEmpty() ? path : assetRoot + "/" + path;
            try (InputStream asset = assets.open(assetPath)) {
                byte[] body = readAll(asset);
                writeResponse(s.getOutputStream(), 200, mimeType(path), body);
            } catch (FileNotFoundException e) {
                writeResponse(s.getOutputStream(), 404, "text/plain; charset=utf-8",
                        ("Not Found: " + path).getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable t) {
            Log.w(TAG, "request failed", t);
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') buf.write(b);
            if (buf.size() > 16384) break;
        }
        if (b == -1 && buf.size() == 0) return null;
        return buf.toString("UTF-8");
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(1024, in.available()));
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
        return out.toByteArray();
    }

    private static void writeResponse(OutputStream out, int code, String mime, byte[] body)
            throws IOException {
        String status = code == 200 ? "OK" : (code == 404 ? "Not Found" : "Error");
        String header = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: no-store\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private static String mimeType(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json; charset=utf-8";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".otf")) return "font/otf";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }
}
