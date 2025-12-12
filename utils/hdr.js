// utils/hdr.js
// HDR/16-bit color processing and tone mapping

/**
 * Convert SDR (8-bit) to HDR (16-bit) color space
 * Applies tone mapping and increases dynamic range
 */
function sdrToHdr16(sdrValue) {
  // Normalize 8-bit to 0-1
  const normalized = sdrValue / 255;
  
  // Apply inverse tone mapping (expand dynamic range)
  // Using an approximation of the reverse ACES tone curve
  let hdr;
  if (normalized <= 0.0181) {
    hdr = normalized * 6.2;
  } else {
    hdr = (2.7 * normalized - 0.405) / (1 - 0.899 * normalized);
  }
  
  // Scale to 16-bit range (0-65535)
  return Math.round(Math.max(0, Math.min(65535, hdr * 65535)));
}

/**
 * Convert HDR (16-bit) to SDR (8-bit) for display
 * Applies tone mapping to compress dynamic range
 */
function hdr16ToSdr(hdrValue) {
  // Normalize 16-bit to 0-1
  const normalized = hdrValue / 65535;
  
  // Apply ACES tone mapping curve
  let sdr;
  if (normalized <= 0.0181) {
    sdr = normalized / 6.2;
  } else {
    sdr = (0.899 * normalized + 0.405) / (2.7 - normalized);
  }
  
  // Scale to 8-bit range (0-255)
  return Math.round(Math.max(0, Math.min(255, sdr * 255)));
}

/**
 * Apply HDR color grading filters
 * exposure: -2 to +2 (EV stops)
 * contrast: 0.5 to 2.0
 * saturation: 0.5 to 2.0
 * highlights: -1 to +1
 * shadows: -1 to +1
 */
function applyHdrGrading(hdrPixels, grading = {}) {
  const {
    exposure = 0,
    contrast = 1,
    saturation = 1,
    highlights = 0,
    shadows = 0
  } = grading;

  // Exposure adjustment (in EV stops, converted to linear)
  const exposureMultiplier = Math.pow(2, exposure);
  
  return hdrPixels.map(pixel => {
    let [r, g, b] = pixel;
    
    // 1. Apply exposure
    r = r * exposureMultiplier;
    g = g * exposureMultiplier;
    b = b * exposureMultiplier;
    
    // 2. Apply contrast around middle gray (0.5)
    const midpoint = 0.5;
    r = midpoint + (r - midpoint) * contrast;
    g = midpoint + (g - midpoint) * contrast;
    b = midpoint + (b - midpoint) * contrast;
    
    // 3. Separate highlights and shadows (simplified)
    const luminance = (r * 0.3 + g * 0.59 + b * 0.11);
    const isHighlight = luminance > 0.6;
    const isShadow = luminance < 0.4;
    
    if (isHighlight) {
      r = r + highlights * 0.1;
      g = g + highlights * 0.1;
      b = b + highlights * 0.1;
    }
    if (isShadow) {
      r = r + shadows * 0.1;
      g = g + shadows * 0.1;
      b = b + shadows * 0.1;
    }
    
    // 4. Apply saturation
    const lum = 0.3 * r + 0.59 * g + 0.11 * b;
    r = lum + (r - lum) * saturation;
    g = lum + (g - lum) * saturation;
    b = lum + (b - lum) * saturation;
    
    // Clamp to valid range
    return [
      Math.max(0, Math.min(1, r)),
      Math.max(0, Math.min(1, g)),
      Math.max(0, Math.min(1, b))
    ];
  });
}

/**
 * Create HDR metadata for structured prompt
 * Indicates to FIBO that we want HDR-optimized generation
 */
function createHdrMetadata(hdrMode = 'rec2020') {
  return {
    color_space: 'hdr',
    hdr_mode: hdrMode, // rec2020, dolby_vision, or hlg
    bit_depth: 16,
    peak_brightness: 4000, // nits for PQ
    constraints: {
      preserve_highlights: true,
      expanded_shadows: true,
      wide_gamut: true
    }
  };
}

/**
 * Compare SDR and HDR versions of the same spec
 * Returns comparison data for UI display
 */
function compareColorSpaces(imageUrl, gradingProfile = {}) {
  return {
    sdr: {
      url: imageUrl,
      colorSpace: 'sRGB',
      bitDepth: 8,
      dynamicRange: '0 - 255',
      description: 'Standard dynamic range (traditional display)'
    },
    hdr: {
      url: imageUrl, // Would be different URL from HDR generation in real implementation
      colorSpace: 'Rec. 2020 / PQ',
      bitDepth: 16,
      dynamicRange: '0 - 65535',
      description: 'Extended dynamic range (HDR displays)',
      grading: gradingProfile
    },
    metadata: createHdrMetadata()
  };
}

module.exports = {
  sdrToHdr16,
  hdr16ToSdr,
  applyHdrGrading,
  createHdrMetadata,
  compareColorSpaces
};
