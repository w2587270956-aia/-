import Foundation
import WebKit

/// 通过 appassets://local/... 提供内置网页资源，使 WKWebView 拥有稳定的 localStorage 来源，
/// 并完全离线运行（不申请网络权限，不访问外部资源）。
final class LocalAssetSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url,
              url.host == "local",
              let root = Bundle.main.resourceURL?.appendingPathComponent("www", isDirectory: true) else {
            fail(urlSchemeTask, status: 404)
            return
        }

        var relative = url.path
        if relative.isEmpty || relative == "/" {
            relative = "/index.html"
        }
        while relative.hasPrefix("/") {
            relative.removeFirst()
        }
        let decoded = relative.removingPercentEncoding ?? relative
        let fileURL = root.appendingPathComponent(decoded, isDirectory: false)

        // 防止路径穿越
        guard fileURL.path.hasPrefix(root.path + "/"),
              let data = try? Data(contentsOf: fileURL) else {
            fail(urlSchemeTask, status: 404)
            return
        }

        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": mimeType(for: fileURL.pathExtension.lowercased()),
                "Cache-Control": "no-cache"
            ]
        )!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // WKWebView 会在页面销毁时调用；无需额外清理。
    }

    private func fail(_ task: WKURLSchemeTask, status: Int) {
        let fallbackURL = task.request.url ?? URL(fileURLWithPath: "/")
        let response = HTTPURLResponse(
            url: fallbackURL,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "text/plain; charset=utf-8"]
        )!
        task.didReceive(response)
        task.didReceive("Not found".data(using: .utf8)!)
        task.didFinish()
    }

    private func mimeType(for ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js": return "application/javascript; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        default: return "application/octet-stream"
        }
    }
}
