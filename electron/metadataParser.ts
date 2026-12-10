import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { getFFmpegPath } from './ffmpegPath';
import { toFFmpegFileInput, validateExistingVideoFilePath } from './security';

const MAX_PARSE_DEPTH = 32;
const MAX_BOX_ITERATIONS = 10000;
const MAX_EBML_ELEMENTS = 20000;

export interface ExtractedVideoMetadata {
  file_size: number;
  duration: number | null;
  width: number | null;
  height: number | null;
  frame_rate: number | null;
  video_codec: string | null;
}

/**
 * Extract metadata for MP4, MOV, WebM, MKV, AVI, WMV files.
 */
export async function extractVideoMetadata(filePath: string): Promise<ExtractedVideoMetadata | null> {
  try {
    const validPath = validateExistingVideoFilePath(filePath);
    if (!validPath) {
      return null;
    }

    const stat = fs.statSync(validPath);
    const fileSize = stat.size;
    const ext = path.extname(validPath).toLowerCase();

    let meta: { duration?: number; width?: number; height?: number; frameRate?: number; videoCodec?: string } | null = null;

    if (ext === '.webm' || ext === '.mkv') {
      meta = extractWebmMetadataNative(validPath, fileSize);
    } else if (ext === '.avi') {
      meta = extractAviMetadataNative(validPath);
    }

    // Fallback or default to MP4/MOV parser
    if (!meta || (!meta.frameRate && ext !== '.webm' && ext !== '.mkv' && ext !== '.avi')) {
      const mp4Meta = extractMp4MetadataNative(validPath, fileSize);
      if (mp4Meta) {
        meta = {
          duration: mp4Meta.duration ?? meta?.duration,
          width: mp4Meta.width ?? meta?.width,
          height: mp4Meta.height ?? meta?.height,
          frameRate: mp4Meta.frameRate ?? meta?.frameRate,
          videoCodec: mp4Meta.videoCodec ?? meta?.videoCodec,
        };
      }
    }

    // If native parser did not return duration or resolution (e.g. WMV files), try FFmpeg fallback
    if (!meta || !meta.duration || !meta.width) {
      const ffmpegMeta = await extractMetadataWithFFmpeg(validPath);
      if (ffmpegMeta) {
        meta = {
          duration: meta?.duration ?? ffmpegMeta.duration,
          width: meta?.width ?? ffmpegMeta.width,
          height: meta?.height ?? ffmpegMeta.height,
          frameRate: meta?.frameRate ?? ffmpegMeta.frameRate,
          videoCodec: meta?.videoCodec ?? ffmpegMeta.videoCodec,
        };
      }
    }

    return {
      file_size: fileSize,
      duration: meta?.duration ?? null,
      width: meta?.width ?? null,
      height: meta?.height ?? null,
      frame_rate: meta?.frameRate ?? null,
      video_codec: meta?.videoCodec ?? null,
    };
  } catch (err) {
    console.error('Failed to extract video metadata:', err);
    return null;
  }
}

/**
 * Extract metadata via FFmpeg CLI fallback (supports WMV, ASF, FLV, MPG, TS, etc.)
 */
export async function extractMetadataWithFFmpeg(filePath: string): Promise<{ duration?: number; width?: number; height?: number; frameRate?: number; videoCodec?: string } | null> {
  const validPath = validateExistingVideoFilePath(filePath);
  const ffmpegBin = getFFmpegPath();
  if (!validPath || !ffmpegBin) {
    return null;
  }

  return new Promise((resolve) => {
    execFile(
      ffmpegBin,
      ['-hide_banner', '-protocol_whitelist', 'file', '-i', toFFmpegFileInput(validPath)],
      {
        encoding: 'utf8',
        timeout: 8000,
      },
      (err, _stdout, stderr) => {
        const output = (stderr || '') + (_stdout || '') + (err?.message || '');
        if (!output) {
          resolve(null);
          return;
        }

        let duration: number | undefined;
        let width: number | undefined;
        let height: number | undefined;
        let frameRate: number | undefined;
        let videoCodec: string | undefined;

        const durMatch = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (durMatch) {
          const h = parseFloat(durMatch[1]);
          const m = parseFloat(durMatch[2]);
          const s = parseFloat(durMatch[3]);
          duration = Math.round((h * 3600 + m * 60 + s) * 100) / 100;
        }

        const streamMatch = output.match(/Stream #\d+:\d+.*?: Video:\s*([a-zA-Z0-9_-]+).*? (\d{2,5})x(\d{2,5})/);
        if (streamMatch) {
          videoCodec = streamMatch[1].toLowerCase();
          width = parseInt(streamMatch[2], 10);
          height = parseInt(streamMatch[3], 10);
        } else {
          const codecOnlyMatch = output.match(/Stream #\d+:\d+.*?: Video:\s*([a-zA-Z0-9_-]+)/);
          if (codecOnlyMatch) {
            videoCodec = codecOnlyMatch[1].toLowerCase();
          }
        }

        const fpsMatch = output.match(/(\d+(?:\.\d+)?)\s*fps/);
        if (fpsMatch) {
          frameRate = Math.round(parseFloat(fpsMatch[1]) * 100) / 100;
        }

        if (duration || width || height || videoCodec) {
          resolve({ duration, width, height, frameRate, videoCodec });
        } else {
          resolve(null);
        }
      }
    );
  });
}

/**
 * Reverse bits of a 32-bit unsigned integer (used for HEVC general_profile_compatibility_flags in RFC 6381)
 */
function reverseBits32(n: number): number {
  let result = 0;
  for (let i = 0; i < 32; i++) {
    result = (result * 2) + ((n >>> i) & 1);
  }
  return result >>> 0;
}

/**
 * Parse video codec string (RFC 6381 where available, otherwise FourCC) from MP4 stsd box content.
 */
function parseVideoCodecFromStsd(buf: Buffer, contentStart: number, contentEnd: number): string | undefined {
  // stsd FullBox header: version(1) + flags(3) + entry_count(4) = 8 bytes
  if (contentStart + 16 > contentEnd) return undefined;
  const entryCount = buf.readUInt32BE(contentStart + 4);
  if (entryCount < 1) return undefined;

  const entryOffset = contentStart + 8;
  const entrySize = buf.readUInt32BE(entryOffset);
  if (entrySize < 8) return undefined;

  const entryEnd = Math.min(contentEnd, entryOffset + entrySize);
  const fourcc = buf.toString('ascii', entryOffset + 4, entryOffset + 8);
  if (!/^[\x20-\x7E]{4}$/.test(fourcc)) return undefined;

  const hex2 = (v: number) => v.toString(16).toUpperCase().padStart(2, '0');
  const dec2 = (v: number) => v.toString(10).padStart(2, '0');

  // VisualSampleEntry fixed header is 86 bytes; child boxes follow
  const childrenStart = entryOffset + 86;
  if (childrenStart + 8 <= entryEnd) {
    let p = childrenStart;
    let childCount = 0;
    while (p + 8 <= entryEnd && childCount < MAX_BOX_ITERATIONS) {
      childCount++;
      const childSize32 = buf.readUInt32BE(p);
      const childType = buf.toString('ascii', p + 4, p + 8);
      if (childSize32 === 1 && p + 16 > entryEnd) break;
      const childSize = childSize32 === 1
        ? Number(buf.readBigUInt64BE(p + 8))
        : childSize32;
      const childHeaderLen = childSize32 === 1 ? 16 : 8;
      if (!Number.isSafeInteger(childSize) || childSize < childHeaderLen || p + childSize > entryEnd) break;

      const cStart = p + childHeaderLen;
      const cEnd = p + childSize;

      if ((fourcc === 'avc1' || fourcc === 'avc3') && childType === 'avcC' && cStart + 4 <= cEnd) {
        const profile = buf.readUInt8(cStart + 1);
        const compat = buf.readUInt8(cStart + 2);
        const level = buf.readUInt8(cStart + 3);
        return `${fourcc}.${hex2(profile)}${hex2(compat)}${hex2(level)}`;
      }

      if ((fourcc === 'hvc1' || fourcc === 'hev1') && childType === 'hvcC' && cStart + 13 <= cEnd) {
        const b1 = buf.readUInt8(cStart + 1);
        const profileSpaceIdx = (b1 >> 6) & 0x03;
        const profileSpace = ['', 'A', 'B', 'C'][profileSpaceIdx] || '';
        const tier = ((b1 >> 5) & 0x01) === 1 ? 'H' : 'L';
        const profileIdc = b1 & 0x1F;
        const compatFlags = buf.readUInt32BE(cStart + 2);
        const compatHex = reverseBits32(compatFlags).toString(16).toUpperCase();
        const levelIdc = buf.readUInt8(cStart + 12);

        const constraintBytes: number[] = [];
        for (let i = 0; i < 6; i++) {
          constraintBytes.push(buf.readUInt8(cStart + 6 + i));
        }
        while (constraintBytes.length > 1 && constraintBytes[constraintBytes.length - 1] === 0) {
          constraintBytes.pop();
        }
        const constraintStr = constraintBytes.map((b) => b.toString(16).toUpperCase()).join('.');
        return `${fourcc}.${profileSpace}${profileIdc}.${compatHex}.${tier}${levelIdc}.${constraintStr}`;
      }

      if (fourcc === 'av01' && childType === 'av1C' && cStart + 4 <= cEnd) {
        const b1 = buf.readUInt8(cStart + 1);
        const b2 = buf.readUInt8(cStart + 2);
        const seqProfile = (b1 >> 5) & 0x07;
        const seqLevelIdx0 = b1 & 0x1F;
        const seqTier0 = ((b2 >> 7) & 0x01) === 1 ? 'H' : 'M';
        const highBitdepth = ((b2 >> 6) & 0x01) === 1;
        const twelveBit = ((b2 >> 5) & 0x01) === 1;
        const bitDepth = highBitdepth ? (twelveBit ? 12 : 10) : 8;
        return `av01.${seqProfile}.${dec2(seqLevelIdx0)}${seqTier0}.${dec2(bitDepth)}`;
      }

      if (fourcc === 'vp09' && childType === 'vpcC' && cStart + 7 <= cEnd) {
        const profile = buf.readUInt8(cStart + 4);
        const level = buf.readUInt8(cStart + 5);
        const bitDepth = (buf.readUInt8(cStart + 6) >> 4) & 0x0F;
        if (bitDepth > 0) {
          return `vp09.${dec2(profile)}.${dec2(level)}.${dec2(bitDepth)}`;
        }
      }

      p += childSize;
    }
  }

  return fourcc.trim();
}

/**
 * Parse MP4 / MOV container (supports faststart and non-faststart moov at end of file)
 */
function extractMp4MetadataNative(filePath: string, fileSize: number): { duration?: number; width?: number; height?: number; frameRate?: number; videoCodec?: string } | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');

    let moovBuf: Buffer | null = null;
    let moovStartOffset = 0;

    // 1. Scan top-level boxes starting from beginning
    let pos = 0;
    let topBoxes = 0;
    const headerBuf = Buffer.alloc(16);

    while (pos + 8 <= fileSize && topBoxes < MAX_BOX_ITERATIONS) {
      topBoxes++;
      const bytesRead = fs.readSync(fd, headerBuf, 0, 8, pos);
      if (bytesRead < 8) break;

      const size32 = headerBuf.readUInt32BE(0);
      const type = headerBuf.toString('ascii', 4, 8);

      let boxSize = BigInt(size32);
      let headerLen = 8;

      if (size32 === 1) {
        const read64 = fs.readSync(fd, headerBuf, 8, 8, pos + 8);
        if (read64 < 8) break;
        boxSize = headerBuf.readBigUInt64BE(8);
        headerLen = 16;
      } else if (size32 === 0) {
        boxSize = BigInt(fileSize - pos);
      }

      if (boxSize < BigInt(headerLen)) break;

      if (type === 'moov') {
        const moovLen = Number(boxSize);
        if (Number.isSafeInteger(moovLen) && moovLen >= headerLen && moovLen <= 64 * 1024 * 1024) {
          moovBuf = Buffer.alloc(moovLen);
          fs.readSync(fd, moovBuf, 0, moovLen, pos);
          moovStartOffset = pos;
        }
        break;
      }

      const nextPos = pos + Number(boxSize);
      if (!Number.isSafeInteger(nextPos) || nextPos <= pos) break;
      pos = nextPos;
    }

    // 2. If moov not found near start, check end of file (non-faststart MP4s)
    if (!moovBuf && fileSize > 8) {
      const searchSize = Math.min(fileSize, 16 * 1024 * 1024); // search last 16MB
      const tailBuf = Buffer.alloc(searchSize);
      const startReadPos = fileSize - searchSize;
      fs.readSync(fd, tailBuf, 0, searchSize, startReadPos);

      // Search for 'moov' ASCII bytes (0x6D 0x6F 0x6F 0x76)
      for (let i = tailBuf.length - 4; i >= 0; i--) {
        if (
          tailBuf[i] === 0x6d &&
          tailBuf[i + 1] === 0x6f &&
          tailBuf[i + 2] === 0x6f &&
          tailBuf[i + 3] === 0x76
        ) {
          // Found 'moov' tag at index i (type offset). Size is 4 bytes before i.
          if (i >= 4) {
            const moovSize32 = tailBuf.readUInt32BE(i - 4);
            const absoluteMoovPos = startReadPos + (i - 4);
            if (moovSize32 > 0 && absoluteMoovPos + moovSize32 <= fileSize) {
              moovBuf = Buffer.alloc(moovSize32);
              fs.readSync(fd, moovBuf, 0, moovSize32, absoluteMoovPos);
              moovStartOffset = absoluteMoovPos;
              break;
            }
          }
        }
      }
    }

    fs.closeSync(fd);
    fd = null;

    if (!moovBuf) return null;

    // 3. Parse moov atom buffer
    let mvhdTimescale = 0;
    let mvhdDuration = 0;

    let videoWidth = 0;
    let videoHeight = 0;
    let videoTimescale = 0;
    let videoDuration = 0;
    let videoSampleCount = 0;
    let videoCodec: string | undefined;

    let totalBoxesVisited = 0;

    function parseBoxes(buf: Buffer, start: number, end: number, depth = 0) {
      if (depth > MAX_PARSE_DEPTH) return;
      let curr = start;
      while (curr + 8 <= end && totalBoxesVisited < MAX_BOX_ITERATIONS) {
        totalBoxesVisited++;
        const size32 = buf.readUInt32BE(curr);
        const type = buf.toString('ascii', curr + 4, curr + 8);
        if (size32 === 1 && curr + 16 > end) break;
        let boxSize = size32 === 1 ? Number(buf.readBigUInt64BE(curr + 8)) : size32;
        const headerLen = size32 === 1 ? 16 : 8;

        if (size32 === 0 || !Number.isSafeInteger(boxSize) || curr + boxSize > end) {
          boxSize = end - curr;
        }
        if (boxSize < headerLen) break;

        const contentStart = curr + headerLen;
        const contentEnd = curr + boxSize;

        if (type === 'mvhd') {
          if (contentStart + 1 <= contentEnd) {
            const version = buf.readUInt8(contentStart);
            if (version === 1 && contentStart + 32 <= contentEnd) {
              mvhdTimescale = buf.readUInt32BE(contentStart + 20);
              mvhdDuration = Number(buf.readBigUInt64BE(contentStart + 24));
            } else if (version === 0 && contentStart + 20 <= contentEnd) {
              mvhdTimescale = buf.readUInt32BE(contentStart + 12);
              mvhdDuration = buf.readUInt32BE(contentStart + 16);
            }
          }
        } else if (type === 'trak') {
          parseTrak(buf, contentStart, contentEnd, depth + 1);
        } else if (type === 'moov' || type === 'mdia' || type === 'minf' || type === 'stbl') {
          parseBoxes(buf, contentStart, contentEnd, depth + 1);
        }

        curr += boxSize;
      }
    }

    function parseTrak(buf: Buffer, start: number, end: number, baseDepth = 0) {
      let isVideoTrack = false;
      let width = 0;
      let height = 0;
      let timescale = 0;
      let duration = 0;
      let sampleCount = 0;
      let trackCodec: string | undefined;

      function scanTrakNodes(curr: number, stop: number, depth: number) {
        if (depth > MAX_PARSE_DEPTH) return;
        while (curr + 8 <= stop && totalBoxesVisited < MAX_BOX_ITERATIONS) {
          totalBoxesVisited++;
          const size32 = buf.readUInt32BE(curr);
          const type = buf.toString('ascii', curr + 4, curr + 8);
          if (size32 === 1 && curr + 16 > stop) break;
          let boxSize = size32 === 1 ? Number(buf.readBigUInt64BE(curr + 8)) : size32;
          const headerLen = size32 === 1 ? 16 : 8;
          if (size32 === 0 || !Number.isSafeInteger(boxSize) || curr + boxSize > stop) {
            boxSize = stop - curr;
          }
          if (boxSize < headerLen) break;

          const contentStart = curr + headerLen;
          const contentEnd = curr + boxSize;

          if (type === 'hdlr') {
            if (contentStart + 12 <= contentEnd) {
              const handlerType = buf.toString('ascii', contentStart + 8, contentStart + 12);
              if (handlerType === 'vide') {
                isVideoTrack = true;
              }
            }
          } else if (type === 'tkhd') {
            if (contentStart + 1 <= contentEnd) {
              const version = buf.readUInt8(contentStart);
              const widthOffset = version === 1 ? 84 : 76;
              if (contentStart + widthOffset + 8 <= contentEnd) {
                width = buf.readUInt32BE(contentStart + widthOffset) >> 16;
                height = buf.readUInt32BE(contentStart + widthOffset + 4) >> 16;
              }
            }
          } else if (type === 'mdhd') {
            if (contentStart + 1 <= contentEnd) {
              const version = buf.readUInt8(contentStart);
              if (version === 1 && contentStart + 32 <= contentEnd) {
                timescale = buf.readUInt32BE(contentStart + 20);
                duration = Number(buf.readBigUInt64BE(contentStart + 24));
              } else if (version === 0 && contentStart + 20 <= contentEnd) {
                timescale = buf.readUInt32BE(contentStart + 12);
                duration = buf.readUInt32BE(contentStart + 16);
              }
            }
          } else if (type === 'stsd') {
            if (!trackCodec) {
              trackCodec = parseVideoCodecFromStsd(buf, contentStart, contentEnd);
            }
          } else if (type === 'stsz') {
            if (contentStart + 8 <= contentEnd) {
              const count = buf.readUInt32BE(contentStart + 4);
              if (count > 0) sampleCount = count;
            }
          } else if (type === 'stts') {
            if (sampleCount === 0 && contentStart + 8 <= contentEnd) {
              const entryCount = buf.readUInt32BE(contentStart + 4);
              let total = 0;
              let entryPos = contentStart + 8;
              const maxEntries = Math.min(entryCount, 500000);
              for (let i = 0; i < maxEntries && entryPos + 8 <= contentEnd; i++) {
                total += buf.readUInt32BE(entryPos);
                entryPos += 8;
              }
              if (total > 0) sampleCount = total;
            }
          } else if (type === 'mdia' || type === 'minf' || type === 'stbl') {
            scanTrakNodes(contentStart, contentEnd, depth + 1);
          }

          curr += boxSize;
        }
      }

      scanTrakNodes(start, end, baseDepth);

      if (isVideoTrack || (width > 0 && height > 0 && videoWidth === 0)) {
        if (width > 0) videoWidth = width;
        if (height > 0) videoHeight = height;
        if (timescale > 0) videoTimescale = timescale;
        if (duration > 0) videoDuration = duration;
        if (sampleCount > 0) videoSampleCount = sampleCount;
        if (trackCodec && !videoCodec) videoCodec = trackCodec;
      }
    }

    parseBoxes(moovBuf, 0, moovBuf.length);

    // Calculate final metrics
    let finalDuration: number | undefined;
    if (videoTimescale > 0 && videoDuration > 0) {
      finalDuration = videoDuration / videoTimescale;
    } else if (mvhdTimescale > 0 && mvhdDuration > 0) {
      finalDuration = mvhdDuration / mvhdTimescale;
    }

    let frameRate: number | undefined;
    if (finalDuration && finalDuration > 0 && videoSampleCount > 0) {
      frameRate = Math.round((videoSampleCount / finalDuration) * 100) / 100;
    }

    return {
      duration: finalDuration ? Math.round(finalDuration * 100) / 100 : undefined,
      width: videoWidth || undefined,
      height: videoHeight || undefined,
      frameRate,
      videoCodec,
    };
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (e) {}
    }
    return null;
  }
}

/**
 * WebM / MKV (Matroska) EBML parser
 */
function extractWebmMetadataNative(filePath: string, fileSize: number): { duration?: number; width?: number; height?: number; frameRate?: number } | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const readSize = Math.min(fileSize, 4 * 1024 * 1024); // Read up to 4MB
    const buf = Buffer.alloc(readSize);
    fs.readSync(fd, buf, 0, readSize, 0);
    fs.closeSync(fd);
    fd = null;

    function readVint(p: number): { value: number; length: number } | null {
      if (p >= buf.length) return null;
      const b0 = buf[p];
      let mask = 0x80;
      let length = 1;
      while (length <= 8 && (b0 & mask) === 0) {
        mask >>= 1;
        length++;
      }
      if (length > 8) return null;

      let val = b0 & (mask - 1);
      for (let i = 1; i < length; i++) {
        if (p + i >= buf.length) return null;
        val = (val * 256) + buf[p + i];
      }
      return { value: val, length };
    }

    function readElementHeader(p: number): { id: number; idLen: number; dataLen: number; headerLen: number } | null {
      if (p >= buf.length) return null;
      let idLen = 1;
      const b0 = buf[p];
      if ((b0 & 0x80) !== 0) idLen = 1;
      else if ((b0 & 0x40) !== 0) idLen = 2;
      else if ((b0 & 0x20) !== 0) idLen = 3;
      else if ((b0 & 0x10) !== 0) idLen = 4;
      else return null;

      if (p + idLen > buf.length) return null;
      let id = 0;
      for (let i = 0; i < idLen; i++) {
        id = (id * 256) + buf[p + i];
      }

      const vint = readVint(p + idLen);
      if (!vint) return null;

      return {
        id,
        idLen,
        dataLen: vint.value,
        headerLen: idLen + vint.length,
      };
    }

    let defaultDurationNs: number | undefined;
    let width: number | undefined;
    let height: number | undefined;
    let elementsVisited = 0;

    function parseEbml(start: number, end: number, depth = 0) {
      if (depth > MAX_PARSE_DEPTH) return;
      let p = start;
      while (p < end && elementsVisited < MAX_EBML_ELEMENTS) {
        elementsVisited++;
        const header = readElementHeader(p);
        if (!header || header.headerLen <= 0 || header.dataLen < 0) break;

        const elemEnd = p + header.headerLen + header.dataLen;
        if (!Number.isSafeInteger(elemEnd) || elemEnd <= p) break;

        // EBML element IDs:
        // 0x18538067: Segment
        // 0x1654AE6B: Tracks
        // 0xAE: TrackEntry
        // 0xE0: Video Settings
        if (
          header.id === 0x18538067 ||
          header.id === 0x1654AE6B ||
          header.id === 0xAE ||
          header.id === 0xE0
        ) {
          parseEbml(p + header.headerLen, Math.min(elemEnd, end), depth + 1);
        } else if (header.id === 0x23E383) {
          // DefaultDuration (nanoseconds per frame)
          const dataStart = p + header.headerLen;
          if (header.dataLen === 4 && dataStart + 4 <= buf.length) {
            defaultDurationNs = buf.readUInt32BE(dataStart);
          } else if (header.dataLen === 8 && dataStart + 8 <= buf.length) {
            defaultDurationNs = Number(buf.readBigUInt64BE(dataStart));
          }
        } else if (header.id === 0xB0) {
          // PixelWidth
          const dataStart = p + header.headerLen;
          if (header.dataLen === 2 && dataStart + 2 <= buf.length) width = buf.readUInt16BE(dataStart);
          else if (header.dataLen === 4 && dataStart + 4 <= buf.length) width = buf.readUInt32BE(dataStart);
        } else if (header.id === 0xBA) {
          // PixelHeight
          const dataStart = p + header.headerLen;
          if (header.dataLen === 2 && dataStart + 2 <= buf.length) height = buf.readUInt16BE(dataStart);
          else if (header.dataLen === 4 && dataStart + 4 <= buf.length) height = buf.readUInt32BE(dataStart);
        }

        p = elemEnd;
      }
    }

    parseEbml(0, buf.length);

    let frameRate: number | undefined;
    if (defaultDurationNs && defaultDurationNs > 0) {
      frameRate = Math.round((1_000_000_000 / defaultDurationNs) * 100) / 100;
    }

    return {
      width,
      height,
      frameRate,
    };
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (e) {}
    }
    return null;
  }
}

/**
 * AVI RIFF parser
 */
function extractAviMetadataNative(filePath: string): { duration?: number; width?: number; height?: number; frameRate?: number } | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64 * 1024); // 64KB header
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    fd = null;

    if (bytesRead < 56) return null;

    const riffType = buf.toString('ascii', 0, 4);
    const aviType = buf.toString('ascii', 8, 12);
    if (riffType !== 'RIFF' || aviType !== 'AVI ') return null;

    let microSecPerFrame = 0;
    let totalFrames = 0;
    let width = 0;
    let height = 0;

    // Scan for 'avih' chunk
    for (let i = 12; i < bytesRead - 40; i++) {
      if (buf.toString('ascii', i, i + 4) === 'avih') {
        const content = i + 8;
        microSecPerFrame = buf.readUInt32LE(content);
        totalFrames = buf.readUInt32LE(content + 16);
        width = buf.readUInt32LE(content + 32);
        height = buf.readUInt32LE(content + 36);
        break;
      }
    }

    let frameRate: number | undefined;
    if (microSecPerFrame > 0) {
      frameRate = Math.round((1_000_000 / microSecPerFrame) * 100) / 100;
    }

    let duration: number | undefined;
    if (frameRate && totalFrames > 0) {
      duration = Math.round((totalFrames / frameRate) * 100) / 100;
    }

    return {
      duration,
      width: width || undefined,
      height: height || undefined,
      frameRate,
    };
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (e) {}
    }
    return null;
  }
}
