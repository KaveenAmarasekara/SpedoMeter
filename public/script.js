const pingButton = document.querySelector('.ping');
const result = document.querySelector('.result');

pingButton.addEventListener('click', async () => {
    const startPing = performance.now();
    await fetch('/ping');
    const endPing = performance.now();

    const pingTime = endPing - startPing;
    result.innerHTML = `Ping: ${pingTime.toFixed(2)} ms`;
});