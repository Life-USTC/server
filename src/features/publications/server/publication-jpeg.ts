type JpegState =
  | "first-byte"
  | "second-byte"
  | "prefix"
  | "marker"
  | "length-high"
  | "length-low"
  | "segment"
  | "scan";

// Validate the main image across chunk boundaries. Entire APP segments and
// scan data can be skipped without retaining the frame or thumbnail bytes.
export class PublicationJpegFrame {
  private state: JpegState = "first-byte";
  private failed = false;
  private offset = 0;
  private marker = 0;
  private length = 0;
  private remaining = 0;
  private componentOffset = -1;
  private inScan = false;
  private sawFrame = false;
  private sawScan = false;
  private endOffset: number | undefined;

  get end() {
    return this.endOffset;
  }

  private reject() {
    this.failed = true;
    return false;
  }

  append(bytes: Uint8Array) {
    if (this.failed || this.end !== undefined) return !this.failed;
    let pos = 0;
    while (pos < bytes.length) {
      switch (this.state) {
        case "first-byte":
          if (bytes[pos++] !== 0xff) return this.reject();
          this.state = "second-byte";
          break;
        case "second-byte":
          if (bytes[pos++] !== 0xd8) return this.reject();
          this.state = "prefix";
          break;
        case "prefix":
          if (bytes[pos++] !== 0xff) return this.reject();
          this.state = "marker";
          break;
        case "scan": {
          const next = bytes.indexOf(0xff, pos);
          if (next < 0) pos = bytes.length;
          else {
            pos = next + 1;
            this.state = "marker";
          }
          break;
        }
        case "marker": {
          const marker = bytes[pos++];
          if (marker === 0xff) break;
          // Escaped FF and restart markers are part of the compressed scan.
          if (
            this.inScan &&
            (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))
          ) {
            this.state = "scan";
            break;
          }
          if (marker === 0xd9) {
            if (!this.sawScan) return this.reject();
            this.endOffset = this.offset + pos;
            return true;
          }
          if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8))
            return this.reject();
          this.marker = marker;
          this.state = "length-high";
          break;
        }
        case "length-high":
          this.length = bytes[pos++] * 256;
          this.state = "length-low";
          break;
        case "length-low": {
          this.length += bytes[pos++];
          if (this.length < 2) return this.reject();
          const marker = this.marker;
          const frame =
            marker <= 0xcf &&
            marker !== 0xc4 &&
            marker !== 0xc8 &&
            marker !== 0xcc;
          this.inScan = marker === 0xda;
          if (
            (frame && this.length < 11) ||
            (this.inScan && (!this.sawFrame || this.length < 8))
          )
            return this.reject();
          this.sawFrame ||= frame;
          this.sawScan ||= this.inScan;
          this.componentOffset = frame ? 5 : this.inScan ? 0 : -1;
          this.remaining = this.length - 2;
          this.state = this.remaining ? "segment" : "prefix";
          break;
        }
        case "segment": {
          const size = Math.min(this.remaining, bytes.length - pos);
          if (this.componentOffset >= 0) {
            if (this.componentOffset < size) {
              const count = bytes[pos + this.componentOffset];
              if (this.length !== (this.inScan ? 6 + 2 * count : 8 + 3 * count))
                return this.reject();
              this.componentOffset = -1;
            } else this.componentOffset -= size;
          }
          pos += size;
          this.remaining -= size;
          if (!this.remaining) this.state = this.inScan ? "scan" : "prefix";
          break;
        }
      }
    }
    this.offset += bytes.length;
    return true;
  }
}

// Return the byte after the first main image's EOI, including for a JPEG
// with progressive scans, an embedded thumbnail or a trailer.
export function publicationJpegEnd(bytes: Uint8Array) {
  const frame = new PublicationJpegFrame();
  frame.append(bytes);
  return frame.end;
}
