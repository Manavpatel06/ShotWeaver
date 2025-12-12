// utils/integrations.js
// Design tool and external platform integrations

/**
 * Export render to Figma format
 * Creates component with metadata and asset
 */
function createFigmaComponent(render) {
  return {
    name: `[Render] ${render.sceneSpec?.description || 'Untitled'}`,
    type: 'COMPONENT',
    visible: true,
    locked: false,
    metadata: {
      seed: render.seed,
      timestamp: render.timestamp,
      prompt: render.sceneSpec?.description || 'No description',
      controls: {
        angle: render.locks?.camera_angle || 'auto',
        focal: render.locks?.lens_focal_length || 'auto'
      }
    },
    fills: [
      {
        type: 'IMAGE',
        imageRef: `image_${render.seed}`,
        scaleMode: 'FILL'
      }
    ],
    documentation: {
      prompt: render.sceneSpec,
      seed: render.seed,
      generatedAt: render.timestamp
    }
  };
}

/**
 * Prepare batch export for Adobe tools (XD, Photoshop)
 */
function createAdobeXMLExport(renders) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<adobeAssets>
  <metadata>
    <createdAt>${new Date().toISOString()}</createdAt>
    <totalAssets>${renders.length}</totalAssets>
    <tool>ShotWeaver</tool>
  </metadata>
  <assets>
    ${renders.map((render, idx) => `
    <asset id="asset_${idx}">
      <name>${render.sceneSpec?.description || `Render ${idx}`}</name>
      <url>${render.image_url}</url>
      <metadata>
        <seed>${render.seed}</seed>
        <prompt>${escapeXml(render.sceneSpec?.description || '')}</prompt>
        <locks>${JSON.stringify(render.locks || {})}</locks>
      </metadata>
    </asset>
    `).join('')}
  </assets>
</adobeAssets>`;
  return xml;
}

/**
 * Create JSON export for third-party tools and APIs
 */
function createStandardExport(renders) {
  return {
    format: 'shotweaver-v1',
    exportedAt: new Date().toISOString(),
    metadata: {
      totalRenders: renders.length,
      tool: 'ShotWeaver',
      bria_fibo_integration: true
    },
    renders: renders.map((render, idx) => ({
      index: idx,
      id: render.id || `render_${idx}`,
      image_url: render.image_url,
      thumbnail_url: render.image_url, // Could generate thumbnail
      structured_prompt: render.sceneSpec,
      seed: render.seed,
      locks: render.locks,
      policy: render.policy_applied,
      generated_at: render.timestamp,
      metadata: {
        prompt: render.sceneSpec?.description,
        controls: {
          camera_angle: render.locks?.camera_angle,
          focal_length: render.locks?.lens_focal_length,
          lighting: render.sceneSpec?.lighting?.conditions,
          color_palette: render.sceneSpec?.aesthetics?.color_scheme
        }
      }
    }))
  };
}

/**
 * Create video metadata for timeline/animation exports
 */
function createTimelineFrame(render, frameDuration = 2000) {
  return {
    duration: frameDuration,
    imageUrl: render.image_url,
    seed: render.seed,
    prompt: render.sceneSpec?.description,
    transitionType: 'fade',
    transitionDuration: 500,
    timing: {
      in: 0,
      out: frameDuration,
      total: frameDuration + 500
    }
  };
}

/**
 * Generate ACES color-graded LUT for export
 * Used for consistent color grading across tools
 */
function generateACESLut(gradingProfile) {
  // Simplified LUT generation (full implementation would generate 3D LUT)
  const lut = {
    format: 'CUBE',
    title: `ShotWeaver_ACES_${Date.now()}`,
    size: 32,
    domain_min: [0, 0, 0],
    domain_max: [1, 1, 1],
    grading: {
      exposure: gradingProfile.exposure || 0,
      contrast: gradingProfile.contrast || 1,
      saturation: gradingProfile.saturation || 1
    },
    lut_data: generateLutData(gradingProfile)
  };
  return lutToString(lut);
}

/**
 * Generate LUT data points (simplified)
 */
function generateLutData(grading) {
  const data = [];
  const size = 8; // Simplified to 8x8x8 for brevity
  
  for (let r = 0; r < size; r++) {
    for (let g = 0; g < size; g++) {
      for (let b = 0; b < size; b++) {
        const rNorm = r / (size - 1);
        const gNorm = g / (size - 1);
        const bNorm = b / (size - 1);
        
        // Apply grading
        const exposure = Math.pow(2, grading.exposure || 0);
        data.push([
          Math.min(1, rNorm * exposure * (grading.contrast || 1)),
          Math.min(1, gNorm * exposure * (grading.contrast || 1)),
          Math.min(1, bNorm * exposure * (grading.contrast || 1))
        ]);
      }
    }
  }
  
  return data;
}

/**
 * Convert LUT to .cube file format
 */
function lutToString(lut) {
  let output = `# ShotWeaver ACES LUT\nTITLE "${lut.title}"\n`;
  output += `DOMAIN_MIN ${lut.domain_min.join(' ')}\n`;
  output += `DOMAIN_MAX ${lut.domain_max.join(' ')}\n`;
  output += `LUT_3D_SIZE ${lut.size}\n\n`;
  
  lut.lut_data.forEach((rgb) => {
    output += `${rgb[0].toFixed(6)} ${rgb[1].toFixed(6)} ${rgb[2].toFixed(6)}\n`;
  });
  
  return output;
}

/**
 * Escape XML special characters
 */
function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

module.exports = {
  createFigmaComponent,
  createAdobeXMLExport,
  createStandardExport,
  createTimelineFrame,
  generateACESLut,
  generateLutData,
  lutToString
};
