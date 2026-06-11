const siteRoot = window.location.origin;
const installCommand = `$u='${siteRoot}'; & ([scriptblock]::Create((irm "$u/install.ps1"))) -BundleUrl "$u/downloads/tracepilot-windows.zip"`;

document.querySelectorAll('[data-install-command]').forEach((node) => {
  node.textContent = installCommand;
});

document.querySelectorAll('[data-install-copy]').forEach((button) => {
  button.setAttribute('data-copy', installCommand);
});

document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const value = button.getAttribute('data-copy') || '';
    await navigator.clipboard.writeText(value);
    button.classList.add('copied');
    const original = button.textContent;
    button.textContent = 'Copied';
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove('copied');
    }, 1200);
  });
});

const canvas = document.querySelector('.trace-canvas');
if (canvas instanceof HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  const nodes = [
    [0.08, 0.28, '#50d6a7'],
    [0.27, 0.62, '#8cb9ff'],
    [0.46, 0.38, '#e6b65c'],
    [0.68, 0.72, '#50d6a7'],
    [0.86, 0.35, '#8cb9ff'],
  ];

  const draw = () => {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.lineWidth = 1.4;
    context.strokeStyle = 'rgba(140, 185, 255, 0.34)';
    context.beginPath();
    nodes.forEach(([x, y], index) => {
      const px = x * rect.width;
      const py = y * rect.height;
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
    context.stroke();
    nodes.forEach(([x, y, color], index) => {
      const px = x * rect.width;
      const py = y * rect.height;
      context.beginPath();
      context.arc(px, py, index === 2 ? 7 : 5, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
      context.beginPath();
      context.arc(px, py, index === 2 ? 18 : 13, 0, Math.PI * 2);
      context.strokeStyle = `${color}66`;
      context.stroke();
    });
  };

  draw();
  window.addEventListener('resize', draw);
}
