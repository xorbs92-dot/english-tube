import Foundation
import Vision
import AppKit
// 사용: ocr <폴더>  → 각 jpg에 대해 한 줄 JSON {"f":이름,"l":[[글자,x,y,w,h,신뢰도]...]}
let dir = CommandLine.arguments[1]
let files = (try! FileManager.default.contentsOfDirectory(atPath: dir)).filter{$0.hasSuffix(".jpg")}.sorted()
for f in files {
  guard let img = NSImage(contentsOfFile: dir+"/"+f), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = false
  req.recognitionLanguages = ["en-US"]
  try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
  var L: [[Any]] = []
  for o in req.results ?? [] {
    if let c = o.topCandidates(1).first {
      let b = o.boundingBox
      L.append([c.string, Double(b.minX), Double(b.minY), Double(b.width), Double(b.height), Double(c.confidence)])
    }
  }
  let d = try! JSONSerialization.data(withJSONObject: ["f": f, "l": L])
  print(String(data: d, encoding: .utf8)!)
}
