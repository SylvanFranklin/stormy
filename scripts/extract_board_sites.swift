import Foundation
import CoreGraphics
import ImageIO

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let files = [("palace", "palaces.png"), ("storm", "storms.png"), ("oracle", "oracles.png"), ("start", "start.png")]
var layers: [String: [[String: Double]]] = [:]
for (kind, filename) in files {
    let url = root.appendingPathComponent("web/board-layers/\(filename)") as CFURL
    guard let source = CGImageSourceCreateWithURL(url, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil), image.width == 1829, image.height == 1219 else { fatalError("Invalid board layer: \(filename)") }
    let width = image.width, height = image.height
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    guard let context = CGContext(data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { fatalError("Cannot read \(filename)") }
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    var seen = [Bool](repeating: false, count: width * height)
    var sites: [[String: Double]] = []
    for index in 0..<(width * height) where !seen[index] && pixels[index * 4 + 3] > 127 {
        var queue = [index], cursor = 0, minX = width, maxX = 0, minY = height, maxY = 0
        seen[index] = true
        while cursor < queue.count {
            let p = queue[cursor]; cursor += 1
            let x = p % width, y = p / width
            minX = min(minX,x); maxX = max(maxX,x); minY = min(minY,y); maxY = max(maxY,y)
            for (nx, ny) in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)] where nx >= 0 && nx < width && ny >= 0 && ny < height {
                let next = ny * width + nx
                if !seen[next] && pixels[next * 4 + 3] > 127 { seen[next] = true; queue.append(next) }
            }
        }
        guard queue.count > 100 else { fatalError("Unexpected small mark in \(filename)") }
        sites.append(["x": Double(minX + maxX + 1) / 2, "y": Double(minY + maxY + 1) / 2])
    }
    layers[kind] = sites.sorted { $0["y"]! < $1["y"]! }
    print("\(kind): \(sites.count) markers")
}
let output: [String: Any] = ["width": 1829, "height": 1219, "layers": layers]
let data = try JSONSerialization.data(withJSONObject: output, options: [.prettyPrinted, .sortedKeys])
try data.write(to: root.appendingPathComponent("web/src/board-sites.json"))
