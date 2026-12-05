import { expect, type Page } from '@playwright/test';

// Check decoded, audible samples in both directions, rather than container time alone.
export async function expectAudible(page: Page, selector = '[data-testid="call-remote-audio"]') {
  // Speaker monitoring may open another capture of this media element. Chromium
  // can leave an older capture silent, so each assertion obtains a fresh sample.
  await page.evaluate(async () => {
    const scope = window as unknown as { callAudioTest?: { context: AudioContext } };
    const previous = scope.callAudioTest;
    scope.callAudioTest = undefined;
    if (previous && previous.context.state !== 'closed') await previous.context.close();
  });
  await expect
    .poll(
      () =>
        page.evaluate(async (selector) => {
          const element = document.querySelector<HTMLAudioElement>(selector);
          const stream = element?.srcObject instanceof MediaStream ? element.srcObject : undefined;
          const sourceId = stream?.id || element?.getAttribute('src');
          if (!element || element.paused || element.muted || !sourceId) return false;
          const scope = window as unknown as {
            callAudioTest?: { context: AudioContext; analyser: AnalyserNode; sourceUrl: string };
          };
          if (!scope.callAudioTest || scope.callAudioTest.sourceUrl !== sourceId) {
            const previous = scope.callAudioTest;
            scope.callAudioTest = undefined;
            if (previous && previous.context.state !== 'closed') await previous.context.close();
            const context = new AudioContext();
            const analyser = context.createAnalyser();
            // Capture a copy instead of diverting playback through Web Audio, which bypasses setSinkId.
            const captured =
              stream ??
              (element as HTMLAudioElement & { captureStream(): MediaStream }).captureStream();
            if (!captured.getAudioTracks().length) {
              await context.close();
              return false;
            }
            context.createMediaStreamSource(captured).connect(analyser);
            const silent = context.createGain();
            silent.gain.value = 0;
            analyser.connect(silent).connect(context.destination);
            scope.callAudioTest = { context, analyser, sourceUrl: sourceId };
          }
          await scope.callAudioTest.context.resume();
          const samples = new Float32Array(2048);
          scope.callAudioTest.analyser.getFloatTimeDomainData(samples);
          return samples.some((value) => Math.abs(value) > 0.003);
        }, selector),
      { timeout: 15_000 },
    )
    .toBe(true);
}
