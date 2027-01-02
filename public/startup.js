/* Keep this classic script independent of the module graph and its CSS. */
(function () {
  'use strict';
  var finished = false, failed = false, timer, started, remaining = 12000;
  var previousDialog;
  var failureReason = 'timeout';

  function report(stage, reason) {
    document.documentElement.setAttribute('data-water-startup', stage + (reason ? ':' + reason : ''));
    try {
      var plugins = window.Capacitor && window.Capacitor.Plugins;
      var bridge = plugins && plugins.WaterAnalytics;
      if (bridge && bridge.startup) {
        var result = bridge.startup(reason ? { stage: stage, reason: reason } : { stage: stage });
        if (result && result.catch) result.catch(function () {});
      }
    } catch (_) { /* Telemetry is optional. */ }
  }

  function stop() {
    finished = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    window.removeEventListener('error', onError, true);
    window.removeEventListener('unhandledrejection', onRejection);
  }

  function showRetry() {
    var retry = document.getElementById('startup-retry');
    if (!retry) return;
    document.removeEventListener('readystatechange', showRetry);
    previousDialog = document.querySelector('dialog[open]');
    if (previousDialog) previousDialog.close();
    document.body.removeAttribute('inert');
    // The foreground deadline can expire while the WebView is still painting.
    // Keep the late-frame recovery path, and reserve the error for actual failures.
    if (failureReason === 'timeout') {
      retry.querySelector('p').textContent = 'Игра загружается дольше обычного. Можно ещё подождать.';
      retry.querySelector('button').textContent = 'Повторить запуск';
    }
    retry.hidden = false;
    var button = retry.querySelector('button');
    button.onclick = function () {
      button.disabled = true;
      failed = false;
      report('retry');
      location.reload();
    };
    button.focus();
  }

  function fail(reason) {
    if (finished) return;
    stop();
    failed = true;
    failureReason = reason;
    report('failed', reason);
    document.addEventListener('readystatechange', showRetry);
    showRetry();
  }

  function schedule() {
    clearTimeout(timer);
    if (started !== undefined) remaining -= performance.now() - started;
    started = undefined;
    if (!document.hidden) {
      started = performance.now();
      timer = setTimeout(function () { if (!document.hidden) fail(failureReason); }, remaining);
    }
  }

  function onError(event) {
    // A failed image/font can still use the existing menu fallback.
    if (event.target && event.target.tagName === 'SCRIPT') fail('script');
    else if (event.error instanceof SyntaxError) fail('script');
    else if (event.error) failureReason = 'runtime';
  }
  function onRejection() { failureReason = 'runtime'; }

  window.waterStartup = {
    loading: function () { if (!finished) report('loading'); },
    ready: function () {
      // A timeout offers a retry without discarding an in-flight late frame.
      if (finished && !failed) return;
      stop();
      if (failed) {
        failed = false;
        document.removeEventListener('readystatechange', showRetry);
        document.getElementById('startup-retry').hidden = true;
        if (previousDialog && !previousDialog.open) previousDialog.showModal();
      }
      document.body.setAttribute('data-app-ready', '');
      report('first_frame');
    }
  };
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection);
  document.addEventListener('visibilitychange', schedule);
  schedule();
  report('js_boot');
}());
