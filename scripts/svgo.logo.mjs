// Configuración de svgo para el logo del Vibe Pack: conserva trazos separados (para animarlos), viewBox y HEX.
const config = {
  multipass: true,
  floatPrecision: 0,
  plugins: [
    { name: 'preset-default', params: { overrides: { mergePaths: false, removeViewBox: false, convertColors: false, sortAttrs: false } } },
    'removeDimensions',
    { name: 'removeAttrs', params: { attrs: ['xmlns:c2pa'] } },
  ],
};

export default config;
