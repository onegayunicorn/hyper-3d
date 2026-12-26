/* global AbortController, DOMException, FormData, MutationObserver, URL, URLSearchParams, TextEncoder, btoa, clearTimeout, document, fetch, queueMicrotask, setTimeout, window */

(function () {
  "use strict";

  if (window.hyper3d) return;

  var SDK_VERSION = "3.11.0";
  var PROTOCOL_VERSION = 1;
  var MANIFEST_TYPE = "application/hyper3d-manifest";
  var CONFIG_TYPE = "application/hyper3d-runtime-config";
  var DEFAULT_API_BASE_URL = "https://api.hyper3d.com/api";
  var DEFAULT_SITE_ORIGIN = "https://hyper3d.ai";
  var ALLOWED_API_ORIGINS = {
    "https://api.hyper3d.com": true,
    "https://backend-dev.deemos.com": true,
  };
  var DEFAULT_HOST_TIMEOUT_MS = 10000;
  var DIRECT_TRANSPORT = "task-api-direct-v1";
  var READY = "hyper3d.runtime.ready";
  var INIT = "hyper3d.runtime.init";
  var AUTH_REQUIRED = "hyper3d.runtime.auth-required";
  var AUTH_REQUEST = "hyper3d.runtime.auth-request";
  var AUTH_RESPONSE = "hyper3d.runtime.auth-response";
  var OAUTH_TRANSACTION_KEY = "hyper3d.oauth.transaction.v1";
  var OAUTH_CALLBACK_KEY = "hyper3d.oauth.callback.v1";
  var resolveInit;
  var rejectInit;
  var runtime;
  var hostSiteOrigin;
  var updateAttributionSite;
  var initPromise = new Promise(function (resolve, reject) {
    resolveInit = resolve;
    rejectInit = reject;
  });

  // Account UI state never contains credentials. All account reads reuse the
  // existing OAuth or iframe-host authorization without starting login.
  var accountListeners = new Set();
  var notificationListeners = new Set();
  var accountState = Object.freeze({ status: "initializing", account: null, refreshStatus: "idle", recovery: null, lastUpdatedAt: null, revision: 0 });
  var authenticationFlight;
  var accountToken = null;
  var accountEpoch = 0;
  var authReadSequence = 0;
  var infoReadSequence = 0;
  var accountTimer;
  var infoFlight;
  var lastInfoReadAt = 0;
  var notificationSequence = 0;
  var creditRevision = 0;
  var invocationSequence = 0;
  var activeInvocations = new Map();
  var invocationListeners = new Set();
  // Bundled independently of the host App; keep locales aligned with agent/i18n.ts.
  var UI_LANGUAGE_KEY = "hyper3d.ui-language.v1";
  var uiLanguageNames = { en: "English", zh: "简体中文", de: "Deutsch", ja: "日本語", ko: "한국어", ru: "Русский" };
  var uiMessages = {
    en: {
      topUp: "Top up credits ↗", viewPlans: "View plans ↗", refreshBalance: "Refresh balance", refreshAccount: "Refresh account", reauthorize: "Reauthorize", checkTaskStatus: "Check task status", checking: "Checking…", noticeOccurrences: "{count} occurrences", noticeQueue: "{count} notices", taskIdentity: "Task {id}",
      dismissNotification: "Dismiss notification",
      settings: "Settings", settingsDescription: "Manage preferences for this App in this browser.", language: "Language", system: "Follow system", resetPosition: "Reset watermark position",
      creditConfirmation: "Require credit confirmation", done: "Done", confirmTitle: "Confirm credit usage",
      confirmDescription: "This action will use Credits from your account. The amount depends on the operation and settings. Continue?",
      dontAsk: "Don’t ask again", cancel: "Cancel", ok: "OK", brandLink: "{brand} — opens in a new tab",
      accountSettings: "Account settings", account: "Account", creditAmount: "{amount} credits", creditsUnavailable: "Credits unavailable",
      runningTasks: "Running tasks", tasksRunning: "{count} tasks running", editingImage: "Editing image", generatingImage: "Generating image",
      retrievingResult: "Retrieving result", riggingModel: "Rigging model", editingModel: "Editing 3D model", splittingModel: "Splitting model", generating3d: "Generating 3D", processing: "Processing", completed: "Completed", timedOut: "Request timed out",
      canceled: "Canceled", taskCanceled: "Task canceled", insufficientCredits: "Insufficient credits", checkInput: "Check your input", requestFailed: "Request failed",
      subscriptionRequired: "Subscription required", chooseEligiblePlan: "Choose an eligible plan.",
      authorizationRequired: "Authorization required", reauthorizeToContinue: "Reauthorize to continue.", accessDenied: "Access denied",
      checkAccountPermissions: "Check your account permissions.", tooManyRequests: "Too many requests", tryAgainLater: "Please try again later.",
      waitTimedOut: "Wait timed out", stoppedWaiting: "Stopped waiting", stoppingDoesNotCancel: "Stopping here does not cancel the task.",
      submissionStatusUnknown: "Submission status unknown. Check task history before retrying.", selectionRequired: "Selection required",
      inputNoticeBody: "Check the image, prompt and settings.", taskStatusBeforeRetry: "Check task status before retrying.",
      connectionAndInputs: "Check your connection and inputs.",
    },
    zh: {
      topUp: "充值 ↗", viewPlans: "查看套餐 ↗", refreshBalance: "刷新余额", refreshAccount: "刷新账户", reauthorize: "重新授权", checkTaskStatus: "查询任务状态", checking: "查询中…", noticeOccurrences: "出现 {count} 次", noticeQueue: "{count} 条通知", taskIdentity: "任务 {id}",
      dismissNotification: "关闭通知",
      settings: "设置", settingsDescription: "管理此浏览器中当前应用的偏好设置。", language: "语言", system: "跟随系统", resetPosition: "重置水印位置",
      creditConfirmation: "启用扣费确认", done: "完成", confirmTitle: "确认使用 Credits",
      confirmDescription: "此操作将消耗你账户中的 Credits，具体数量取决于操作及设置。是否继续？",
      dontAsk: "不再提示", cancel: "取消", ok: "确认", brandLink: "{brand} — 在新标签页中打开",
      accountSettings: "账户设置", account: "账户", creditAmount: "{amount} Credits", creditsUnavailable: "余额暂不可用",
      runningTasks: "进行中的任务", tasksRunning: "{count} 个任务进行中", editingImage: "正在编辑图像", generatingImage: "正在生成图像",
      retrievingResult: "正在获取结果", riggingModel: "正在绑定骨骼", editingModel: "正在编辑 3D 模型", splittingModel: "正在拆分模型", generating3d: "正在生成 3D", processing: "处理中", completed: "已完成", timedOut: "请求超时",
      canceled: "已取消", taskCanceled: "任务已取消", insufficientCredits: "Credits 不足", checkInput: "请检查输入", requestFailed: "请求失败",
      subscriptionRequired: "需要订阅", chooseEligiblePlan: "请选择符合条件的套餐。",
      authorizationRequired: "需要授权", reauthorizeToContinue: "请重新授权后继续。", accessDenied: "访问被拒绝",
      checkAccountPermissions: "请检查账户权限。", tooManyRequests: "请求过多", tryAgainLater: "请稍后重试。",
      waitTimedOut: "等待超时", stoppedWaiting: "已停止等待", stoppingDoesNotCancel: "停止等待不会取消任务。",
      submissionStatusUnknown: "提交状态未知。请先在任务记录中确认，再重试。", selectionRequired: "需要选择",
      inputNoticeBody: "请检查图片、提示词和设置。", taskStatusBeforeRetry: "请先检查任务状态，再重试。",
      connectionAndInputs: "请检查网络连接和输入内容。",
    },
    de: {
      topUp: "Credits aufladen ↗", viewPlans: "Tarife ansehen ↗", refreshBalance: "Guthaben aktualisieren", refreshAccount: "Konto aktualisieren", reauthorize: "Erneut autorisieren", checkTaskStatus: "Aufgabenstatus prüfen", checking: "Wird geprüft…", noticeOccurrences: "{count} Vorkommen", noticeQueue: "{count} Mitteilungen", taskIdentity: "Aufgabe {id}",
      dismissNotification: "Mitteilung schließen",
      settings: "Einstellungen", settingsDescription: "Einstellungen für diese App in diesem Browser verwalten.", language: "Sprache", system: "Systemsprache verwenden", resetPosition: "Wasserzeichen zurücksetzen",
      creditConfirmation: "Credit-Bestätigung verlangen", done: "Fertig", confirmTitle: "Credit-Nutzung bestätigen",
      confirmDescription: "Diese Aktion verbraucht Credits deines Kontos. Die Anzahl hängt von der Aktion und den Einstellungen ab. Fortfahren?",
      dontAsk: "Nicht erneut fragen", cancel: "Abbrechen", ok: "OK", brandLink: "{brand} — öffnet einen neuen Tab",
      accountSettings: "Kontoeinstellungen", account: "Konto", creditAmount: "{amount} Credits", creditsUnavailable: "Guthaben nicht verfügbar",
      runningTasks: "Laufende Aufgaben", tasksRunning: "{count} laufende Aufgaben", editingImage: "Bild wird bearbeitet", generatingImage: "Bild wird generiert",
      retrievingResult: "Ergebnis wird abgerufen", riggingModel: "Modell wird geriggt", editingModel: "3D-Modell wird bearbeitet", splittingModel: "Modell wird zerlegt", generating3d: "3D wird generiert", processing: "Wird verarbeitet", completed: "Abgeschlossen", timedOut: "Zeitüberschreitung",
      canceled: "Abgebrochen", taskCanceled: "Aufgabe abgebrochen", insufficientCredits: "Nicht genügend Credits", checkInput: "Eingabe prüfen", requestFailed: "Anfrage fehlgeschlagen",
      subscriptionRequired: "Abonnement erforderlich", chooseEligiblePlan: "Wähle einen passenden Tarif.",
      authorizationRequired: "Autorisierung erforderlich", reauthorizeToContinue: "Erneut autorisieren, um fortzufahren.", accessDenied: "Zugriff verweigert",
      checkAccountPermissions: "Überprüfe die Kontoberechtigungen.", tooManyRequests: "Zu viele Anfragen", tryAgainLater: "Bitte später erneut versuchen.",
      waitTimedOut: "Warten wegen Zeitüberschreitung beendet", stoppedWaiting: "Warten beendet", stoppingDoesNotCancel: "Das Beenden des Wartens bricht die Aufgabe nicht ab.",
      submissionStatusUnknown: "Übermittlungsstatus unbekannt. Prüfe den Aufgabenverlauf, bevor du es erneut versuchst.", selectionRequired: "Auswahl erforderlich",
      inputNoticeBody: "Prüfe Bild, Prompt und Einstellungen.", taskStatusBeforeRetry: "Prüfe den Aufgabenstatus, bevor du es erneut versuchst.",
      connectionAndInputs: "Prüfe deine Verbindung und Eingaben.",
    },
    ja: {
      topUp: "チャージ ↗", viewPlans: "プランを見る ↗", refreshBalance: "残高を更新", refreshAccount: "アカウントを更新", reauthorize: "再認証", checkTaskStatus: "タスク状況を確認", checking: "確認中…", noticeOccurrences: "{count} 回発生", noticeQueue: "{count} 件の通知", taskIdentity: "タスク {id}",
      dismissNotification: "通知を閉じる",
      settings: "設定", settingsDescription: "このブラウザーでのアプリの設定を管理します。", language: "言語", system: "システムの言語に従う", resetPosition: "透かしの位置をリセット",
      creditConfirmation: "クレジット使用の確認を求める", done: "完了", confirmTitle: "クレジット使用の確認",
      confirmDescription: "この操作はアカウントのクレジットを消費します。消費量は操作と設定によって異なります。続行しますか？",
      dontAsk: "次回から表示しない", cancel: "キャンセル", ok: "確認", brandLink: "{brand} — 新しいタブで開く",
      accountSettings: "アカウント設定", account: "アカウント", creditAmount: "{amount} クレジット", creditsUnavailable: "残高を取得できません",
      runningTasks: "実行中のタスク", tasksRunning: "{count} 件のタスクを実行中", editingImage: "画像を編集中", generatingImage: "画像を生成中",
      retrievingResult: "結果を取得中", riggingModel: "リギング中", editingModel: "3D モデルを編集中", splittingModel: "モデルを分割中", generating3d: "3D を生成中", processing: "処理中", completed: "完了", timedOut: "タイムアウト",
      canceled: "キャンセル済み", taskCanceled: "タスクがキャンセルされました", insufficientCredits: "クレジット不足", checkInput: "入力を確認してください", requestFailed: "リクエスト失敗",
      subscriptionRequired: "サブスクリプションが必要です", chooseEligiblePlan: "利用可能なプランを選択してください。",
      authorizationRequired: "認証が必要です", reauthorizeToContinue: "再認証して続行してください。", accessDenied: "アクセスが拒否されました",
      checkAccountPermissions: "アカウントの権限を確認してください。", tooManyRequests: "リクエストが多すぎます", tryAgainLater: "しばらくしてから再試行してください。",
      waitTimedOut: "待機がタイムアウトしました", stoppedWaiting: "待機を停止しました", stoppingDoesNotCancel: "ここで待機を停止しても、タスクはキャンセルされません。",
      submissionStatusUnknown: "送信状態を確認できません。再試行する前にタスク履歴を確認してください。", selectionRequired: "選択が必要です",
      inputNoticeBody: "画像、プロンプト、設定を確認してください。", taskStatusBeforeRetry: "再試行する前にタスクの状態を確認してください。",
      connectionAndInputs: "接続と入力内容を確認してください。",
    },
    ko: {
      topUp: "크레딧 충전 ↗", viewPlans: "요금제 보기 ↗", refreshBalance: "잔액 새로고침", refreshAccount: "계정 새로고침", reauthorize: "다시 인증", checkTaskStatus: "작업 상태 확인", checking: "확인 중…", noticeOccurrences: "{count}회 발생", noticeQueue: "알림 {count}개", taskIdentity: "작업 {id}",
      dismissNotification: "알림 닫기",
      settings: "설정", settingsDescription: "이 브라우저에서 앱 환경설정을 관리합니다.", language: "언어", system: "시스템 언어 사용", resetPosition: "워터마크 위치 초기화",
      creditConfirmation: "크레딧 사용 확인 요청", done: "완료", confirmTitle: "크레딧 사용 확인",
      confirmDescription: "이 작업은 계정의 크레딧을 사용합니다. 사용량은 작업과 설정에 따라 달라집니다. 계속하시겠습니까?",
      dontAsk: "다시 묻지 않기", cancel: "취소", ok: "확인", brandLink: "{brand} — 새 탭에서 열기",
      accountSettings: "계정 설정", account: "계정", creditAmount: "{amount} 크레딧", creditsUnavailable: "잔액을 확인할 수 없음",
      runningTasks: "실행 중인 작업", tasksRunning: "작업 {count}개 실행 중", editingImage: "이미지 편집 중", generatingImage: "이미지 생성 중",
      retrievingResult: "결과 가져오는 중", riggingModel: "리깅 중", editingModel: "3D 모델 편집 중", splittingModel: "모델 분할 중", generating3d: "3D 생성 중", processing: "처리 중", completed: "완료됨", timedOut: "요청 시간 초과",
      canceled: "취소됨", taskCanceled: "작업 취소됨", insufficientCredits: "크레딧 부족", checkInput: "입력을 확인하세요", requestFailed: "요청 실패",
      subscriptionRequired: "구독 필요", chooseEligiblePlan: "사용 가능한 요금제를 선택하세요.",
      authorizationRequired: "인증 필요", reauthorizeToContinue: "다시 인증한 후 계속하세요.", accessDenied: "접근 거부",
      checkAccountPermissions: "계정 권한을 확인하세요.", tooManyRequests: "요청이 너무 많습니다", tryAgainLater: "잠시 후 다시 시도하세요.",
      waitTimedOut: "대기 시간 초과", stoppedWaiting: "대기 중지", stoppingDoesNotCancel: "여기서 대기를 중지해도 작업이 취소되지는 않습니다.",
      submissionStatusUnknown: "제출 상태를 알 수 없습니다. 다시 시도하기 전에 작업 기록을 확인하세요.", selectionRequired: "선택 필요",
      inputNoticeBody: "이미지, 프롬프트 및 설정을 확인하세요.", taskStatusBeforeRetry: "다시 시도하기 전에 작업 상태를 확인하세요.",
      connectionAndInputs: "연결 및 입력 내용을 확인하세요.",
    },
    ru: {
      topUp: "Пополнить ↗", viewPlans: "Тарифы ↗", refreshBalance: "Обновить баланс", refreshAccount: "Обновить аккаунт", reauthorize: "Авторизоваться", checkTaskStatus: "Проверить задачу", checking: "Проверка…", noticeOccurrences: "Повторений: {count}", noticeQueue: "Уведомлений: {count}", taskIdentity: "Задача {id}",
      dismissNotification: "Закрыть уведомление",
      settings: "Настройки", settingsDescription: "Настройки этого приложения в текущем браузере.", language: "Язык", system: "Язык системы", resetPosition: "Сбросить положение водяного знака",
      creditConfirmation: "Запрашивать подтверждение списания", done: "Готово", confirmTitle: "Подтвердите списание кредитов",
      confirmDescription: "Это действие расходует кредиты вашего аккаунта. Количество зависит от операции и настроек. Продолжить?",
      dontAsk: "Больше не спрашивать", cancel: "Отмена", ok: "ОК", brandLink: "{brand} — откроется в новой вкладке",
      accountSettings: "Настройки аккаунта", account: "Аккаунт", creditAmount: "Кредиты: {amount}", creditsUnavailable: "Баланс недоступен",
      runningTasks: "Выполняемые задачи", tasksRunning: "Задач в работе: {count}", editingImage: "Редактирование изображения", generatingImage: "Генерация изображения",
      retrievingResult: "Получение результата", riggingModel: "Создание скелета", editingModel: "Редактирование 3D-модели", splittingModel: "Разделение модели", generating3d: "Генерация 3D", processing: "Обработка", completed: "Готово", timedOut: "Время ожидания истекло",
      canceled: "Отменено", taskCanceled: "Задача отменена", insufficientCredits: "Недостаточно кредитов", checkInput: "Проверьте ввод", requestFailed: "Ошибка запроса",
      subscriptionRequired: "Требуется подписка", chooseEligiblePlan: "Выберите подходящий тариф.",
      authorizationRequired: "Требуется авторизация", reauthorizeToContinue: "Повторно авторизуйтесь, чтобы продолжить.", accessDenied: "Доступ запрещён",
      checkAccountPermissions: "Проверьте права доступа аккаунта.", tooManyRequests: "Слишком много запросов", tryAgainLater: "Повторите попытку позже.",
      waitTimedOut: "Ожидание завершилось по тайм-ауту", stoppedWaiting: "Ожидание остановлено", stoppingDoesNotCancel: "Остановка ожидания не отменяет задачу.",
      submissionStatusUnknown: "Статус отправки неизвестен. Проверьте историю задач перед повторной попыткой.", selectionRequired: "Требуется выбор",
      inputNoticeBody: "Проверьте изображение, промпт и настройки.", taskStatusBeforeRetry: "Проверьте статус задачи перед повторной попыткой.",
      connectionAndInputs: "Проверьте подключение и введённые данные.",
    },
  };
  function normalizeUiLanguage(value) {
    try {
      var language = Intl.getCanonicalLocales(value.trim().replace(/_/g, '-'))[0].split('-')[0];
      return Object.prototype.hasOwnProperty.call(uiMessages, language) ? language : null;
    } catch { return null; }
  }
  var uiLanguagePreference = 'system';
  try { uiLanguagePreference = normalizeUiLanguage(window.localStorage.getItem(UI_LANGUAGE_KEY)) || 'system'; }
  catch { /* Language selection remains available without storage. */ }
  function resolveUiLanguage() {
    if (uiLanguagePreference !== 'system') return uiLanguagePreference;
    var navigator = window.navigator || {};
    var candidates = (navigator.languages || []).concat(navigator.language || []);
    for (var index = 0; index < candidates.length; index++) {
      var language = normalizeUiLanguage(candidates[index]);
      if (language) return language;
    }
    return 'en';
  }
  var uiLanguage = resolveUiLanguage();
  function uiText(key, values) {
    var text = uiMessages[uiLanguage][key] || uiMessages.en[key] || key;
    return text.replace(/\{(\w+)\}/g, function (match, name) {
      return values && values[name] !== undefined ? String(values[name]) : match;
    });
  }
  var CREDIT_CONFIRMATION_KEY = "hyper3d.credit-confirmation.v2";
  var LEGACY_SKIP_CREDIT_CONFIRMATION_KEY = "hyper3d.skip-credit-confirmation.v1";
  var creditConfirmationEnabled = false;
  var creditConfirmations = [];
  var renderCreditConfirmation;
  try {
    var storedCreditConfirmation = window.localStorage.getItem(CREDIT_CONFIRMATION_KEY);
    if (storedCreditConfirmation === "true" || storedCreditConfirmation === "false") {
      creditConfirmationEnabled = storedCreditConfirmation === "true";
    } else {
      var legacySkipCreditConfirmation = window.localStorage.getItem(LEGACY_SKIP_CREDIT_CONFIRMATION_KEY);
      if (legacySkipCreditConfirmation === "true" || legacySkipCreditConfirmation === "false") {
        creditConfirmationEnabled = legacySkipCreditConfirmation !== "true";
      }
    }
  } catch { /* Restricted storage keeps the default confirmation disabled. */ }

  function setCreditConfirmationEnabled(enabled) {
    creditConfirmationEnabled = Boolean(enabled);
    try { window.localStorage.setItem(CREDIT_CONFIRMATION_KEY, String(creditConfirmationEnabled)); }
    catch { /* Retain the preference for this page when storage is unavailable. */ }
  }

  function confirmCreditCharge(signal) {
    if (signal && signal.aborted) return Promise.reject(new DOMException("The operation was aborted", "AbortError"));
    if (!creditConfirmationEnabled) return Promise.resolve();
    if (!renderCreditConfirmation) return Promise.reject(runtimeError(null, "CONFIRMATION_UNAVAILABLE", "Unable to display the credit confirmation. Please reload this App."));
    return new Promise(function (resolve, reject) {
      var item = { finish: function (accepted) {
        var index = creditConfirmations.indexOf(item);
        if (index < 0) return;
        creditConfirmations.splice(index, 1);
        if (signal) signal.removeEventListener("abort", onAbort);
        renderCreditConfirmation();
        if (accepted) resolve();
        else reject(new DOMException("The operation was canceled before submission", "AbortError"));
      } };
      var onAbort = function () { item.finish(false); };
      creditConfirmations.push(item);
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      renderCreditConfirmation();
    });
  }

  function publishInvocations() {
    var active = Array.from(activeInvocations.values()).filter(function (item) {
      return item.epoch === null || item.epoch === accountEpoch ||
        (item.accountId && accountState.account && item.accountId === accountState.account.id);
    });
    invocationListeners.forEach(function (listener) {
      try { listener(active); } catch { /* UI must not interrupt generation. */ }
    });
  }

  function beginInvocation(capability, input) {
    var item = {
      id: ++invocationSequence, epoch: null, accountId: null,
      labelKey: capability === 'image.edit' ? (input && input.source_image ? 'editingImage' : 'generatingImage')
        : capability === 'rodin.all-in-one' ? (input && input.generation_type === 'rigging' ? 'riggingModel' : input && input.generation_type === 'bang' ? 'splittingModel' : input && (input.generation_type === 'edit' || input.model) ? 'editingModel' : 'generating3d') : 'processing',
    };
    activeInvocations.set(item.id, item);
    publishInvocations();
    return item;
  }

  function publishAccount(status, account, refresh) {
    refresh = refresh || {};
    var sameAccount = JSON.stringify(accountState.account) === JSON.stringify(account);
    var next = sameAccount ? accountState.account : account ? Object.freeze(Object.assign({}, account)) : null;
    var refreshStatus = refresh.status || accountState.refreshStatus;
    var lastUpdatedAt = refresh.updatedAt !== undefined ? refresh.updatedAt : accountState.lastUpdatedAt;
    var recovery = refresh.recovery !== undefined ? refresh.recovery : accountState.recovery;
    if (accountState.status === status && sameAccount && accountState.refreshStatus === refreshStatus && accountState.lastUpdatedAt === lastUpdatedAt && accountState.recovery === recovery) return;
    accountState = Object.freeze({ status: status, account: next, refreshStatus: refreshStatus, recovery: recovery, lastUpdatedAt: lastUpdatedAt, revision: accountState.revision + 1 });
    publishInvocations();
    accountListeners.forEach(function (listener) {
      try { listener(accountState); } catch { /* UI listeners cannot break auth. */ }
    });
  }

  function accountReadFailed(error) {
    var authRequired = error && (error.status === 401 || error.code === "AUTH_REQUIRED" || error.oauthError === "invalid_grant");
    var forbidden = error && (error.status === 403 || ["PERMISSION_DENIED", "NO_SUCH_USER"].indexOf(error.code) >= 0);
    var unauthorized = authRequired || forbidden;
    if (authRequired) {
      // Pending reads from this failed session cannot reopen silent recovery.
      authReadSequence++;
      infoReadSequence++;
    }
    var account = unauthorized ? null : accountState.account;
    // Request health and session/data state are independent. Preserve the last
    // successful snapshot and debit baseline during transient failures.
    publishAccount(account ? "signed-in" : "signed-out", account, {
      status: "error", updatedAt: unauthorized ? null : accountState.lastUpdatedAt,
      recovery: authRequired ? "authorize" : forbidden ? "permission" : "retry",
    });
  }

  function observeToken(value) {
    var token = typeof value === "string" && value.trim() ? value.trim() : null;
    if (token !== accountToken) {
      creditConfirmations.slice().forEach(function (item) { item.finish(false); });
      accountToken = token;
      accountEpoch++;
      publishInvocations();
      infoReadSequence++;
      publishAccount(token ? "signed-in" : "signed-out", null, { status: "idle", updatedAt: null,
        recovery: !token && accountState.recovery === "authorize" ? "authorize" : null });
    } else if (!token && accountState.recovery !== "authorize") {
      publishAccount("signed-out", null, { status: "idle", recovery: null, updatedAt: null });
    }
    return token;
  }

  async function readExistingToken(config, reason) {
    var sequence = ++authReadSequence;
    var provider = config.authProvider;
    if (accountState.recovery === "authorize") {
      // getAccessToken may refresh, so polling must not call it after recovery
      // has failed. Only a non-refreshing peek may discover a new session.
      var replacement = provider && typeof provider.peekAccessToken === "function"
        ? await provider.peekAccessToken() : null;
      if (sequence !== authReadSequence) return null;
      replacement = typeof replacement === "string" ? replacement.trim() : null;
      if (!replacement || replacement === accountToken) {
        throw runtimeError(null, "AUTH_REQUIRED", "Reauthorize to continue");
      }
      return observeToken(replacement);
    }
    try {
      var token = config.manifest.auth !== "none" && provider && typeof provider.getAccessToken === "function"
        ? await provider.getAccessToken({ capabilities: config.manifest.capabilities.slice(), reason: reason })
        : null;
      token = typeof token === "string" && token.trim() ? token.trim() : null;
      if (sequence === authReadSequence) observeToken(token);
      return token;
    } catch (error) {
      if (sequence === authReadSequence) accountReadFailed(error);
      throw error;
    }
  }

  function accountNumber(value, key) {
    return value && typeof value[key] === "number" && Number.isFinite(value[key]) ? value[key] : undefined;
  }

  // Keep the wallet calculation aligned with accountSummary.ts and the display
  // conversion in AgentUserSummary.tsx. Only active subscriptions contribute.
  function normalizeAccountInfo(data) {
    var meta = data && data.meta;
    if (!meta || typeof meta !== "object" || Array.isArray(meta) || typeof meta.user_uuid !== "string" || !meta.user_uuid.trim()) {
      throw runtimeError(null, "PROTOCOL_ERROR", "Invalid account response");
    }
    var balance = accountNumber(meta, "balance");
    var frozen = accountNumber(meta, "frozen");
    var subscriptions = meta.subscriptions && meta.subscriptions.active_subscriptions;
    var wallet = Array.isArray(subscriptions) ? subscriptions.reduce(function (sum, item) {
      return sum + (accountNumber(item, "wallet_balance") || 0);
    }, 0) : 0;
    var total = balance !== undefined || frozen !== undefined || wallet !== 0
      ? (balance || 0) + (frozen || 0) + wallet
      : accountNumber(meta, "credits") ?? accountNumber(meta, "wallet_balance");
    return {
      id: meta.user_uuid,
      name: typeof meta.username === "string" && meta.username.trim() ? meta.username.trim() : "Account",
      avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : null,
      credits: Number.isFinite(total) ? Math.max(0, Number((total * 0.1).toFixed(6))) : null,
    };
  }

  async function readAccountInfo(token, signal) {
    var response = await fetch(runtime.apiBaseUrl + "/user/get_info", {
      method: "POST",
      credentials: "omit",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: /^Bearer\s/i.test(token) ? token : "Bearer " + token,
      },
      body: "{}",
      signal: signal,
    });
    if (!response.ok) {
      var error = runtimeError(null, "ACCOUNT_UNAVAILABLE", "Unable to read account (HTTP " + response.status + ")");
      error.status = response.status;
      throw error;
    }
    var data = await response.json();
    if (!data || (data.error && data.error !== "OK")) {
      throw runtimeError(null, data && ["PERMISSION_DENIED", "NO_SUCH_USER"].indexOf(data.error) >= 0 ? data.error : "ACCOUNT_UNAVAILABLE", "Unable to read account");
    }
    return normalizeAccountInfo(data);
  }

  function emitNotification(notification) {
    var event = Object.freeze(Object.assign({ id: ++notificationSequence }, notification));
    notificationListeners.forEach(function (listener) {
      try { listener(event); } catch { /* Notifications must not fail tasks. */ }
    });
  }

  function notify(message) {
    if (!message || typeof message.text !== "string" || !message.text.trim()) return;
    emitNotification({ type: "message", text: message.text, tone: ["success", "error"].indexOf(message.tone) >= 0 ? message.tone : "info" });
  }

  function taskFailureNotice(error, activity) {
    var code = error.code || "EXECUTION_FAILED";
    var kind = ["INSUFFICIENT_BALANCE", "API_INSUFFICIENT_FUNDS", "INSUFFICIENT_UNFROZEN_BALANCE"].indexOf(code) >= 0 ? "balance"
      : ["SUBSCRIPTION_REQUIRED", "API_NO_ACTIVE_SUBSCRIPTION", "API_SUBSCRIPTION_PLAN_TOO_LOW", "ACCOUNT_NEED_PAYMENT"].indexOf(code) >= 0 ? "subscription"
      : error.status === 401 || code === "AUTH_REQUIRED" ? "authorize"
      : error.status === 403 || code === "PERMISSION_DENIED" ? "permission"
      : error.status === 429 || ["RATE_LIMITED", "API_PARALLELISM_LIMIT_REACHED"].indexOf(code) >= 0 ? "rate-limit"
      : code === "TIMEOUT" || error.name === "AbortError" ? "interrupted"
      : ["Canceled", "Cancelled"].indexOf(error.stage) >= 0 ? "canceled"
      : error.stage === "NeedSelection" ? "selection"
      : ["INVALID_INPUT", "INVALID_REQUEST", "NO_IMAGE_OR_PROMPT", "TOO_MANY_IMAGES", "UNSUPPORTED_IMAGE_TYPE", "OBJECT_NOT_FOUND_ON_IMAGE", "API_OBJECT_NOT_FOUND_ON_IMAGE", "IMAGE_CONTENT_VIOLATION", "RISK_CONTROL_TRIGGERED", "INCOMPLETE_PACK_SETTINGS", "IMAGE_LABEL_LENGTH_TOO_LONG"].indexOf(code) >= 0 ? "input" : "failed";
    return { type: "task-error", kind: kind, code: code, status: error.status,
      task_uuid: error.task_uuid || null, stage: error.stage || null,
      label: activity.label || (activity.labelKey ? uiText(activity.labelKey) : 'Processing'), accountId: activity.accountId };
  }

  function loadAccountInfo(force, allowAuthRetry = true) {
    if (accountState.recovery === "authorize") return Promise.reject(runtimeError(null, "AUTH_REQUIRED", "Reauthorize to continue"));
    if (!accountToken) return Promise.resolve(null);
    var token = accountToken;
    var epoch = accountEpoch;
    if (!force && infoFlight && infoFlight.token === token && infoFlight.epoch === epoch) return infoFlight.promise;
    var sequence = ++infoReadSequence;
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 8000);
    var flight = { token: token, epoch: epoch };
    lastInfoReadAt = Date.now();
    publishAccount(accountState.status, accountState.account, { status: "loading" });
    flight.promise = (async function () {
      try {
        var account = await readAccountInfo(token, controller.signal);
        if (epoch !== accountEpoch || sequence !== infoReadSequence) return accountState.account;
        var previous = accountState.account;
        publishAccount("signed-in", account, { status: "success", recovery: null, updatedAt: Date.now() });
        if (previous && previous.id === account.id && Number.isFinite(previous.credits) && Number.isFinite(account.credits) && previous.credits > account.credits) {
          creditRevision++;
          emitNotification({ type: "credits-changed", amount: Number((previous.credits - account.credits).toFixed(6)), balance: account.credits });
        }
        return accountState.account;
      } catch (error) {
        if (epoch !== accountEpoch || sequence !== infoReadSequence) throw error;
        if (error.status === 401) {
          // Only this rejected session may be invalidated. Account reads are
          // safe to retry once; never replay a generation request here.
          var provider = runtime.authProvider;
          try {
            if (provider && typeof provider.invalidateAccessToken === "function") {
              await provider.invalidateAccessToken(token);
            }
            if (epoch !== accountEpoch || sequence !== infoReadSequence) return accountState.account;
            if (allowAuthRetry) {
              var refreshSequence = authReadSequence + 1;
              var freshToken = await readExistingToken(runtime, "account-unauthorized");
              if (refreshSequence !== authReadSequence) return accountState.account;
              if (freshToken && freshToken !== token && freshToken === accountToken) {
                return await loadAccountInfo(true, false);
              }
              if (!freshToken && !accountToken) accountReadFailed(error);
            }
          } catch (refreshError) {
            if (epoch === accountEpoch && sequence === infoReadSequence) accountReadFailed(refreshError);
            throw refreshError;
          }
        }
        if (epoch === accountEpoch && sequence === infoReadSequence) accountReadFailed(error);
        throw error;
      } finally {
        clearTimeout(timeout);
        if (infoFlight === flight) infoFlight = null;
      }
    })();
    infoFlight = flight;
    return flight.promise;
  }

  async function refreshAccount(force) {
    var config = await initPromise;
    var previousToken = accountToken;
    await readExistingToken(config, "account-state");
    if (!force && previousToken === accountToken && accountState.recovery === "authorize") return accountState.account;
    return loadAccountInfo(force);
  }

  async function checkAccountSession() {
    var config = await initPromise;
    var previousToken = accountToken;
    await readExistingToken(config, "account-state");
    if (accountToken && (previousToken !== accountToken || (accountState.recovery !== "authorize" && (!accountState.account || accountState.refreshStatus === "error") && Date.now() - lastInfoReadAt >= 30000))) {
      await loadAccountInfo();
    }
  }

  function scheduleAccountCheck() {
    clearTimeout(accountTimer);
    if (!accountListeners.size || (runtime && runtime.manifest.auth === "none")) return;
    accountTimer = setTimeout(function () {
      if (document.visibilityState === "hidden") { scheduleAccountCheck(); return; }
      checkAccountSession().catch(function () {}).finally(scheduleAccountCheck);
    }, 2000);
  }

  function subscribeAccount(listener) {
    if (typeof listener !== "function") throw new TypeError("Account listener must be a function");
    accountListeners.add(listener);
    try { listener(accountState); } catch { /* Isolate UI listeners. */ }
    refreshAccount().catch(function () {}).finally(scheduleAccountCheck);
    return function () {
      accountListeners.delete(listener);
      if (!accountListeners.size) clearTimeout(accountTimer);
    };
  }

  function refreshVisibleAccount() {
    if (accountListeners.size && document.visibilityState !== "hidden") {
      refreshAccount().catch(function () {});
    }
  }

  function runtimeError(payload, fallbackCode, fallbackMessage) {
    var nested = payload && payload.error;
    var source = nested && typeof nested === "object" ? nested : payload;
    var message = source && source.message;
    if (Array.isArray(message)) message = message.join("; ");
    var error = new Error(
      (typeof message === "string" && message) ||
      (typeof nested === "string" && nested !== "OK" && nested) ||
      fallbackMessage || "Hyper3D task request failed"
    );
    error.name = "Hyper3DArtifactError";
    error.code = (source && source.code) ||
      (typeof nested === "string" && /^[A-Z][A-Z_]+$/.test(nested) && nested !== "OK" && nested) ||
      fallbackCode || "EXECUTION_FAILED";
    error.retriable = Boolean(source && source.retriable);
    error.details = source && source.details;
    return error;
  }

  function readJsonScript(type) {
    var element = document.querySelector('script[type="' + type + '"]');
    if (!element || !element.textContent) return null;

    try {
      return JSON.parse(element.textContent);
    } catch {
      return null;
    }
  }

  function officialSiteOrigin(value) {
    if (typeof value !== "string" || !value) return null;
    try {
      var url = new URL(value);
      if (url.username || url.password) return null;
      return [DEFAULT_SITE_ORIGIN, "https://hyper3d.cn"].includes(url.origin)
        ? url.origin
        : null;
    } catch {
      return null;
    }
  }

  function readManifest() {
    var value = readJsonScript(MANIFEST_TYPE);
    if (!value) return null;

    var version = value.version == null ? value.runtimeVersion : value.version;
    if (
      version !== PROTOCOL_VERSION ||
      ["none", "on-demand", "required"].indexOf(value.auth) < 0 ||
      !Array.isArray(value.capabilities)
    ) {
      return null;
    }

    return {
      version: PROTOCOL_VERSION,
      auth: value.auth,
      capabilities: value.capabilities
        .filter(function (item) {
          return typeof item === "string" && item.trim();
        })
        .map(function (item) {
          return item.trim();
        }),
    };
  }

  function createOAuthProvider(value) {
    function endpoint(input) {
      var url = new URL(input);
      var local = ["localhost", "127.0.0.1", "[::1]"].indexOf(url.hostname) >= 0;
      if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
          url.username || url.password || url.hash || url.search) {
        throw runtimeError(null, "OAUTH_CONFIG_INVALID", "Invalid OAuth URL");
      }
      return url.href.replace(/\/$/, "");
    }

    var origin = new URL(window.location.href).origin;
    var base = endpoint(value.baseUrl);
    var issuer = endpoint(value.issuer || base + "/api/grant/oauth");
    var authorizationEndpoint = endpoint(value.authorizationEndpoint || issuer + "/authorize");
    var tokenEndpoint = endpoint(value.tokenEndpoint || issuer + "/token");
    var resource = endpoint(value.resource || base + "/api");
    var clientId = endpoint(value.clientId || origin + "/oauth-client.json");
    var redirectUri = endpoint(value.redirectUri || origin + "/oauth-callback.html");
    if (new URL(clientId).origin !== origin || new URL(redirectUri).origin !== origin) {
      throw runtimeError(null, "OAUTH_CONFIG_INVALID", "OAuth client and callback must use the App origin");
    }
    var scope = value.scope || "frontend:access offline_access";
    var identity = JSON.stringify([issuer, tokenEndpoint, clientId, redirectUri, resource, scope]);
    var tokenKey = "hyper3d.oauth.tokens.v1:" + identity;
    var refreshPromise;
    var loginPromise;

    function read(key, storage) {
      var raw = (storage || window.sessionStorage).getItem(key);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    }

    function saveTokens(data) {
      var lifetime = Number(data.expires_in);
      if (typeof data.access_token !== "string" || !data.access_token.trim() ||
          !/^Bearer$/i.test(data.token_type || "") || !Number.isFinite(lifetime) || lifetime <= 0) {
        throw runtimeError(null, "OAUTH_TOKEN_INVALID", "Invalid OAuth token response");
      }
      var tokens = {
        accessToken: data.access_token,
        refreshToken: typeof data.refresh_token === "string" ? data.refresh_token : null,
        expiresAt: Date.now() + lifetime * 1000,
      };
      window.localStorage.setItem(tokenKey, JSON.stringify(tokens));
      return tokens.accessToken;
    }

    async function exchange(params) {
      var response = await fetch(tokenEndpoint, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(Object.assign({ client_id: clientId, resource: resource }, params)).toString(),
      });
      var data = await response.json();
      if (!response.ok) {
        var error = runtimeError(null, "OAUTH_TOKEN_FAILED", "OAuth token request failed");
        error.oauthError = data.error;
        throw error;
      }
      return saveTokens(data);
    }

    function base64url(bytes) {
      var binary = "";
      bytes.forEach(function (byte) { binary += String.fromCharCode(byte); });
      return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }

    async function completeCallback() {
      // Persist credentials across page closure; keep PKCE/callback state tab-local.
      const legacyTokens = window.sessionStorage.getItem(tokenKey);
      if (legacyTokens !== null) {
        if (window.localStorage.getItem(tokenKey) === null) window.localStorage.setItem(tokenKey, legacyTokens);
        window.sessionStorage.removeItem(tokenKey);
      }
      var callback = read(OAUTH_CALLBACK_KEY);
      if (!callback) return;
      window.sessionStorage.removeItem(OAUTH_CALLBACK_KEY);
      var transaction = read(OAUTH_TRANSACTION_KEY);
      window.sessionStorage.removeItem(OAUTH_TRANSACTION_KEY);
      if (!transaction || transaction.identity !== identity ||
          typeof callback.state !== "string" || !callback.state || callback.state !== transaction.state ||
          !Number.isFinite(transaction.createdAt) || Date.now() - transaction.createdAt > 10 * 60 * 1000 ||
          transaction.createdAt > Date.now() || typeof transaction.verifier !== "string") {
        throw runtimeError(null, "OAUTH_STATE_INVALID", "OAuth callback is invalid or expired");
      }
      if (callback.error) {
        throw runtimeError(null, "OAUTH_ACCESS_DENIED", "OAuth authorization was not completed");
      }
      if (typeof callback.code !== "string" || !callback.code) {
        throw runtimeError(null, "OAUTH_CODE_MISSING", "OAuth authorization code is missing");
      }
      await exchange({
        grant_type: "authorization_code",
        code: callback.code,
        code_verifier: transaction.verifier,
        redirect_uri: redirectUri,
      });
    }

    return {
      initialize: completeCallback,
      peekAccessToken: function () {
        var tokens = read(tokenKey, window.localStorage);
        return tokens && tokens.accessToken && tokens.expiresAt > Date.now() + 30000 ? tokens.accessToken : null;
      },
      getAccessToken: async function () {
        var tokens = read(tokenKey, window.localStorage);
        if (!tokens) return null;
        if (tokens.accessToken && tokens.expiresAt > Date.now() + 30000) return tokens.accessToken;
        if (!tokens.refreshToken) throw runtimeError(null, "AUTH_REQUIRED", "Authorization has expired");
        if (!refreshPromise) {
          async function refreshTokens() {
            // Another tab may have refreshed or cleared the shared credentials.
            var latest = read(tokenKey, window.localStorage);
            if (!latest) return null;
            if (latest.accessToken && latest.expiresAt > Date.now() + 30000) return latest.accessToken;
            if (!latest.refreshToken) return null;
            try {
              return await exchange({ grant_type: "refresh_token", refresh_token: latest.refreshToken });
            } catch (error) {
              if (error.oauthError === "invalid_grant") {
                var current = read(tokenKey, window.localStorage);
                if (current && current.refreshToken === latest.refreshToken) window.localStorage.removeItem(tokenKey);
                throw runtimeError(null, "AUTH_REQUIRED", "Authorization has expired");
              }
              throw error;
            }
          }
          // Serialize rotating refresh tokens across tabs when Web Locks is available.
          var locks = window.navigator && window.navigator.locks;
          refreshPromise = (locks ? locks.request(tokenKey, refreshTokens) : refreshTokens())
            .finally(function () { refreshPromise = null; });
        }
        return refreshPromise;
      },
      requestAccessToken: function () {
        if (window.parent !== window) {
          return Promise.reject(runtimeError(null, "AUTH_REQUIRED", "Open this App in a new tab to connect"));
        }
        if (!loginPromise) {
          loginPromise = (async function () {
            if (!globalThis.crypto || !globalThis.crypto.subtle) {
              throw runtimeError(null, "OAUTH_CRYPTO_UNAVAILABLE", "OAuth requires a secure browser context");
            }
            var state = base64url(globalThis.crypto.getRandomValues(new Uint8Array(32)));
            var verifier = base64url(globalThis.crypto.getRandomValues(new Uint8Array(32)));
            var challenge = base64url(new Uint8Array(await globalThis.crypto.subtle.digest(
              "SHA-256", new TextEncoder().encode(verifier)
            )));
            window.sessionStorage.removeItem(OAUTH_CALLBACK_KEY);
            window.sessionStorage.setItem(OAUTH_TRANSACTION_KEY, JSON.stringify({
              identity: identity, state: state, verifier: verifier, createdAt: Date.now(),
            }));
            var url = new URL(authorizationEndpoint);
            url.search = new URLSearchParams({
              client_id: clientId, response_type: "code", redirect_uri: redirectUri,
              resource: resource, scope: scope, state: state,
              code_challenge: challenge, code_challenge_method: "S256", prompt: "consent",
            }).toString();
            window.location.assign(url.href);
            throw runtimeError(null, "AUTH_REDIRECTING", "Redirecting to OAuth authorization");
          })();
          loginPromise.catch(function (error) {
            if (error.code !== "AUTH_REDIRECTING") loginPromise = null;
          });
        }
        return loginPromise;
      },
      invalidateAccessToken: function (rejectedToken) {
        var tokens = read(tokenKey, window.localStorage);
        if (tokens && (!rejectedToken || tokens.accessToken === rejectedToken)) {
          tokens.accessToken = null;
          tokens.expiresAt = 0;
          window.localStorage.setItem(tokenKey, JSON.stringify(tokens));
        }
      },
    };
  }

  function normalizeApiBaseUrl(value) {
    try {
      var url = new URL(value || DEFAULT_API_BASE_URL, window.location.href);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      var loopback =
        url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname === "[::1]";
      var sameOrigin = url.origin === new URL(window.location.href).origin;
      if (!ALLOWED_API_ORIGINS[url.origin] && !loopback && !sameOrigin) {
        return null;
      }
      url.search = "";
      url.hash = "";
      return url.toString().replace(new RegExp("/$"), "");
    } catch {
      return null;
    }
  }

  function readRuntimeConfig() {
    var value = readJsonScript(CONFIG_TYPE) || {};
    var timeout = Number(value.hostHandshakeTimeoutMs);

    return {
      oauth: value.oauth || null,
      apiBaseUrl:
        normalizeApiBaseUrl(value.apiBaseUrl) || DEFAULT_API_BASE_URL,
      hostHandshakeTimeoutMs:
        Number.isFinite(timeout) && timeout >= 250 && timeout <= 10000
          ? timeout
          : DEFAULT_HOST_TIMEOUT_MS,
    };
  }

  function createRequestId() {
    if (
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === "function"
    ) {
      return "req_" + globalThis.crypto.randomUUID();
    }
    return (
      "req_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2)
    );
  }

  function wait(ms, signal) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) {
        reject(new DOMException("The operation was aborted", "AbortError"));
        return;
      }

      var onAbort = function () {
        clearTimeout(timer);
        reject(new DOMException("The operation was aborted", "AbortError"));
      };
      var timer = setTimeout(function () {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  function notifyAuthRequired(config, reason) {
    if (config.notificationPort) {
      config.notificationPort.postMessage({
        type: AUTH_REQUIRED,
        reason: reason,
      });
    }
  }

  async function getAccessToken(config, reason) {
    if (config.manifest.auth === "none") return null;

    var provider = config.authProvider;
    var token;
    var waitingForAuthorization = accountState.recovery === "authorize";
    try { token = await readExistingToken(config, reason); }
    catch (error) { if (waitingForAuthorization || error.code !== "AUTH_REQUIRED") throw error; }

    if (
      !token &&
      provider &&
      typeof provider.requestAccessToken === "function"
    ) {
      var authSequence = ++authReadSequence;
      token = await provider.requestAccessToken({
        capabilities: config.manifest.capabilities.slice(),
        reason: reason,
      });
      if (authSequence === authReadSequence) observeToken(token);
    }

    if (typeof token !== "string" || !token.trim()) {
      notifyAuthRequired(config, reason);
      throw runtimeError(
        null,
        "AUTH_REQUIRED",
        "Sign in to use this capability"
      );
    }
    return token.trim();
  }

  async function request(path, body, config, signal, pageMethod, acceptsTaskError) {
    if (signal && signal.aborted) throw new DOMException("The operation was aborted", "AbortError");
    var token = pageMethod === "GET"
      ? await readExistingToken(config, "video-status")
      : await getAccessToken(config, "missing-token");
    if (pageMethod && !token) throw runtimeError(null, "AUTH_REQUIRED", "Page capabilities require authorization");
    if (signal && signal.aborted) throw new DOMException("The operation was aborted", "AbortError");
    var multipart = body instanceof FormData;
    var headers = {};
    if (!multipart && body != null) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = /^Bearer\s/i.test(token) ? token : "Bearer " + token;
    var response = await fetch(config.apiBaseUrl + path, {
      method: pageMethod || "POST", headers: headers, credentials: "omit", signal: signal,
      redirect: pageMethod ? "error" : "follow",
      body: body == null ? undefined : multipart ? body : JSON.stringify(body),
    });
    var text = await response.text();
    var data;
    try { data = text ? JSON.parse(text) : null; }
    catch { data = { message: text || "Empty task API response" }; }
    if (response.status === 401 && accountToken === token) {
      // A late response for an old session must not log out the current one.
      ++authReadSequence;
      observeToken(null);
      if (config.authProvider && typeof config.authProvider.invalidateAccessToken === "function") {
        await config.authProvider.invalidateAccessToken(token);
      }
      notifyAuthRequired(config, "unauthorized");
    }
    if (!response.ok || (data && data.error && data.error !== "OK" && !(acceptsTaskError && acceptsTaskError(data)))) {
      var error = runtimeError(data, "EXECUTION_FAILED", "Task API request failed (HTTP " + response.status + ")");
      if (response.status === 401) error.code = "AUTH_REQUIRED";
      error.status = response.status;
      error.path = path;
      throw error;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      var protocolError = runtimeError(null, "PROTOCOL_ERROR", "Invalid task API response");
      protocolError.response = data;
      throw protocolError;
    }
    return data;
  }

  function llmBody(input) {
    if (Object.keys(input).some(function (key) { return key !== "prompt" && key !== "image"; })) invalid("llm.ask accepts only prompt and image");
    var prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
    if (!prompt || Array.from(prompt).length > 4000) invalid("The prompt must contain 1 to 4000 characters");
    if (input.image === undefined) return { prompt: prompt };
    var image = input.image;
    if (typeof image !== "string" || image.length > 6990532) invalid("Expected a single image data URL up to 5 MiB");
    var prefix = /^data:image\/(?:png|jpeg|webp|gif);base64,/.exec(image);
    if (!prefix) invalid("Expected a PNG, JPEG, WebP or GIF data URL");
    var encoded = image.slice(prefix[0].length);
    var padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    if (!encoded || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
        encoded.length * 3 / 4 - padding > 5 * 1024 * 1024) invalid("Invalid or oversized base64 image");
    return { prompt: prompt, image: image };
  }

  function videoBody(input) {
    var provider = input.provider;
    var api = input.api;
    var params = input.params;
    if (!["minimax", "doubao", "veo", "pixverse"].includes(provider)) invalid("Unsupported video provider");
    if (!["text_to_video", "image_to_video", "text_to_video/pro", "image_to_video/pro", "transition", "reference", "any_to_video"].includes(api) ||
        (api.endsWith("/pro") && provider !== "veo") || (api === "transition" && provider === "veo") ||
        (["reference", "any_to_video"].includes(api) && !["minimax", "doubao"].includes(provider))) invalid("Unsupported video mode for provider");
    if (!params || typeof params !== "object" || Array.isArray(params) || "label" in params) invalid("Expected video params without label");
    if (!(provider === "doubao" && api === "any_to_video" && params.prompt === undefined) &&
        (typeof params.prompt !== "string" || !params.prompt.trim())) invalid("A video prompt is required");
    var body = { provider: provider, api: api, params: params };
    var fields = ["images", "videos", "audios", "first_frame_img", "last_frame_img"];
    var files = [];
    fields.forEach(function (field) {
      if (input[field] === undefined) return;
      var values = input[field];
      if (!Array.isArray(values) || !Array.from(values).every(function (v) { return v instanceof Blob; })) invalid(field + " must be a Blob/File array");
      values.forEach(function (file) { files.push([field, file]); });
    });
    var count = function (key) { return input[key] ? input[key].length : 0; };
    if (api.startsWith("text_to_video") && files.length) invalid("Text to video does not take files");
    if (api.startsWith("image_to_video") && (count("images") !== 1 || files.length !== 1)) invalid("Image to video requires one image");
    if (api === "transition" && (count("first_frame_img") !== 1 || count("last_frame_img") !== 1 || files.length !== 2)) invalid("Transition requires both frame images");
    if (api === "reference" && (!count("images") || count("images") !== files.length || (provider === "minimax" && files.length > 3))) invalid("Invalid reference images");
    if (api === "any_to_video" && (!files.length || count("first_frame_img") || count("last_frame_img") ||
        (provider === "minimax" && (!count("videos") || ["images", "videos", "audios"].some(function (key) { return count(key) > 3; }))))) invalid("Invalid video reference media");
    if (!files.length) return body;
    var form = new FormData();
    form.append("provider", provider);
    form.append("api", api);
    form.append("params", JSON.stringify(params));
    files.forEach(function (entry) { form.append(entry[0], entry[1]); });
    return form;
  }

  async function pageVideo(path, body, config, signal, method) {
    // A failed task can still have an identity that the App must persist.
    var result = await request(path, body, config, signal, method, function (task) {
      return typeof task.uuid === "string" && Boolean(task.uuid.trim()) &&
        ["Failed", "PaymentFailed", "Canceled"].includes(task.status);
    });
    if (typeof result.uuid !== "string" || !result.uuid.trim() || typeof result.status !== "string" || !result.status) {
      throw runtimeError(null, "PROTOCOL_ERROR", "Video response is missing its task ID or status");
    }
    return result;
  }

  function customRequestPath(value) {
    if (typeof value !== "string" || !value.trim()) invalid("rodin.request path must be a non-empty relative path");
    var path = value.trim();
    if (path[0] !== "/" || path.startsWith("//") || path.indexOf("\\") >= 0 || path.indexOf("#") >= 0) {
      invalid("rodin.request path must stay relative to the configured API base");
    }
    var parsed;
    try { parsed = new URL(path, "https://hyper3d.invalid"); }
    catch { invalid("rodin.request path is invalid"); }
    var decodedPath;
    try { decodedPath = decodeURIComponent(parsed.pathname); }
    catch { invalid("rodin.request path is invalid"); }
    if (parsed.origin !== "https://hyper3d.invalid" || decodedPath.split("/").indexOf("..") >= 0) {
      invalid("rodin.request path must stay relative to the configured API base");
    }
    return parsed.pathname + parsed.search;
  }

  function customRequestQuery(path, query) {
    if (query == null) return path;
    if (typeof query !== "object" || Array.isArray(query)) invalid("rodin.request query must be an object");
    var params = new URLSearchParams();
    Object.keys(query).forEach(function (key) {
      var value = query[key];
      if (value === undefined) return;
      var values = Array.isArray(value) ? value : [value];
      values.forEach(function (item) {
        if (item === null || ["string", "number", "boolean"].indexOf(typeof item) < 0 || (typeof item === "number" && !Number.isFinite(item))) {
          invalid("rodin.request query values must be strings, numbers, booleans, or arrays of them");
        }
        params.append(key, String(item));
      });
    });
    var queryString = params.toString();
    return queryString ? path + (path.indexOf("?") >= 0 ? "&" : "?") + queryString : path;
  }

  function appendCustomFormValues(form, values) {
    if (values == null) return;
    if (typeof values !== "object" || Array.isArray(values)) invalid("rodin.request form must be an object");
    Object.keys(values).forEach(function (key) {
      var value = values[key];
      if (value === undefined) return;
      var items = Array.isArray(value) ? value : [value];
      items.forEach(function (item) {
        if (item === null || ["string", "number", "boolean"].indexOf(typeof item) < 0 || (typeof item === "number" && !Number.isFinite(item))) {
          invalid("rodin.request form values must be strings, numbers, booleans, or arrays of them");
        }
        form.append(key, String(item));
      });
    });
  }

  async function customRequest(input, config, signal) {
    var path = customRequestQuery(customRequestPath(input.path), input.query);
    var method = input.method == null ? "POST" : String(input.method).trim().toUpperCase();
    if (["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].indexOf(method) < 0) invalid("rodin.request method is unsupported");
    var responseType = input.responseType == null ? "json" : input.responseType;
    if (["json", "text", "blob"].indexOf(responseType) < 0) invalid("rodin.request responseType must be json, text, or blob");
    var bodyIsFormData = typeof FormData !== "undefined" && input.body instanceof FormData;
    var hasMultipart = bodyIsFormData || input.form !== undefined;
    if ((method === "GET" || method === "HEAD") && (input.body !== undefined || hasMultipart)) invalid("rodin.request GET and HEAD requests cannot include a body");
    if (input.form !== undefined && input.body !== undefined) invalid("rodin.request body cannot be combined with form");

    var token = await getAccessToken(config, "missing-token");
    var headers = {};
    if (token) headers.Authorization = /^Bearer\s/i.test(token) ? token : "Bearer " + token;
    var body;
    if (bodyIsFormData) {
      body = input.body;
    } else if (hasMultipart) {
      body = new FormData();
      appendCustomFormValues(body, input.form);
    } else if (input.body !== undefined) {
      try { body = JSON.stringify(input.body); }
      catch { invalid("rodin.request body must be JSON-serializable"); }
      if (body === undefined) invalid("rodin.request body must be JSON-serializable");
      headers["Content-Type"] = "application/json";
    }
    var response = await fetch(config.apiBaseUrl + path, {
      method: method, headers: headers, credentials: "omit", signal: signal,
      body: body,
    });
    var data;
    var jsonParseFailed = false;
    if (responseType === "blob") {
      data = await response.blob();
    } else {
      var text = await response.text();
      if (responseType === "text") data = text;
      else {
        try { data = text ? JSON.parse(text) : null; }
        catch { jsonParseFailed = true; data = { message: "Rodin returned a non-JSON response" }; }
      }
    }
    if (response.status === 401 && accountToken === token) {
      ++authReadSequence;
      observeToken(null);
      if (config.authProvider && typeof config.authProvider.invalidateAccessToken === "function") {
        await config.authProvider.invalidateAccessToken(token);
      }
      notifyAuthRequired(config, "unauthorized");
    }
    if (!response.ok) {
      var errorPayload = data && typeof data === "object" && !Array.isArray(data) ? data : { message: typeof data === "string" ? data : "Rodin request failed" };
      var error = runtimeError(errorPayload, "EXECUTION_FAILED", "Rodin request failed (HTTP " + response.status + ")");
      if (response.status === 401) error.code = "AUTH_REQUIRED";
      error.status = response.status;
      error.path = path;
      throw error;
    }
    if (jsonParseFailed) throw runtimeError(data, "PROTOCOL_ERROR", "Invalid Rodin response");
    return data;
  }

  function invalid(message) { throw runtimeError(null, "INVALID_INPUT", message); }

  function validateSource(source, label) {
    if (typeof Blob !== "undefined" && source instanceof Blob) {
      if (!source.size) invalid("The source " + label + " is empty");
      return;
    }
    if (!source || typeof source !== "object" || Array.isArray(source) || typeof source.url !== "string" || !source.url.trim()) {
      invalid("A source " + label + " URL or Blob/File is required");
    }
    ["name", "mime_type"].forEach(function (key) {
      if (source[key] !== undefined && typeof source[key] !== "string") invalid("Source " + key + " must be a string");
    });
    var url;
    try { url = new URL(source.url, document.baseURI || window.location.href); } catch { invalid("Invalid " + label + " URL"); }
    if (["https:", "http:", "data:", "blob:"].indexOf(url.protocol) < 0) invalid("Unsupported " + label + " URL");
  }

  function validateImage(image) { validateSource(image, "image"); }
  function validateModel(model) { validateSource(model, "model"); }

  async function appendSource(form, key, source, label, signal) {
    var blob, filename = source.name, mime = source.mime_type;
    if (typeof Blob !== "undefined" && source instanceof Blob) {
      blob = source;
    } else {
      var url = new URL(source.url, document.baseURI || window.location.href);
      // Resource hosts never receive the user's API credentials.
      var response = await fetch(url.href, { credentials: "omit", signal: signal });
      if (!response.ok) throw runtimeError(null, label.toUpperCase() + "_LOAD_FAILED", "Unable to read source " + label + " (HTTP " + response.status + ")");
      blob = await response.blob();
      if (!filename && ["https:", "http:"].indexOf(url.protocol) >= 0) filename = url.pathname.split("/").pop();
    }
    if (!blob.size) invalid("The source " + label + " is empty");
    form.append(key, mime ? blob.slice(0, blob.size, mime) : blob, filename || label);
  }

  function appendImage(form, image, signal) { return appendSource(form, "images", image, "image", signal); }
  function appendModel(form, model, signal) { return appendSource(form, "model", model, "model", signal); }

  function rodinSettings(input, isRigging, hasAsset, isFastLowpoly, freshOperation, operation) {
    var settings = {
      generation_mode: "Brilliant", brilliant_mode: "gen-2.5-max",
      geometry: "Base", resolution: "High", geometry_file_format: "glb", material: "PBR",
      mesh_export_type: "Raw", texture_mode: "medium",
    };
    if (isRigging) Object.assign(settings, { brilliant_mode: "gen-2.5-high", material: "None", resolution: "Basic" });
    if (freshOperation) {
      settings.material = "All";
      if (freshOperation === "generate") settings.texture_mode = "high";
    }
    if (isFastLowpoly) settings = {
      geometry: "Base", resolution: "High", geometry_file_format: "fbx", material: "All",
      mesh_export_type: "Quad", align_ground: true, texture_mode: "high",
    };
    // Asset routes inherit source settings on the backend; send only explicit overrides.
    if (hasAsset) settings = {};
    if (["generate", "fast_lowpoly", "edit", "bang", "rigging"].indexOf(operation) < 0) settings = {};
    if (input === undefined) return settings;
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid("settings must be an object");
    // Defaults are recommendations; the backend validates explicit fields and combinations.
    return { ...settings, ...input };
  }

  function hasRodinModel(input) {
    return input.model !== undefined || input.model_file_id !== undefined;
  }

  function rodinOperation(input) {
    return input.generation_type === undefined ? (hasRodinModel(input) ? "edit" : "generate") : input.generation_type;
  }

  function jsonField(value) {
    try {
      var encoded = JSON.stringify(value, function (_key, item) {
        if (["function", "symbol", "bigint"].indexOf(typeof item) >= 0 ||
            (typeof item === "number" && !Number.isFinite(item)) ||
            (typeof Blob !== "undefined" && item instanceof Blob)) invalid("Field must be JSON-compatible");
        return item;
      });
      if (encoded === undefined) invalid("Field must be JSON-compatible");
      return encoded;
    } catch (error) {
      if (error.code === "INVALID_INPUT") throw error;
      invalid("Field cannot be serialized as JSON");
    }
  }

  function appendRodinField(form, key, value) {
    if (value === undefined) return;
    if (typeof Blob !== "undefined" && value instanceof Blob) {
      form.append(key, value, value.name || key);
    } else if (Array.isArray(value) && value.length && value.every(function (item) { return typeof Blob !== "undefined" && item instanceof Blob; })) {
      value.forEach(function (file) { form.append(key, file, file.name || key); });
    } else {
      var encoded = jsonField(value);
      form.append(key, typeof value === "string" ? value : encoded);
    }
  }

  function rodinForm(input, settings) {
    var form = new FormData();
    // Keep resource fetching separate from encoding backend fields. New fields are not dropped.
    Object.keys(input).forEach(function (key) {
      if (key === "animation_files" && input[key] !== undefined) {
        input[key].forEach(function (file, index) {
          // This API field contains FBX clips; unnamed Blobs still need a file extension.
          form.append(key, file, file.name || "animation-" + (index + 1) + ".fbx");
        });
      } else if (["model", "images", "settings", "generation_type", "conditions"].indexOf(key) < 0) appendRodinField(form, key, input[key]);
    });
    form.append("generation_type", rodinOperation(input));
    form.append("settings", jsonField(settings));
    form.append("conditions", jsonField(input.conditions === undefined ? {} : input.conditions));
    return form;
  }

  function report(options, progress, taskUuid) {
    if (typeof options.onProgress === "function") options.onProgress(progress, { task_uuid: taskUuid });
  }

  var modelMimeTypes = { glb: "model/gltf-binary", gltf: "model/gltf+json", usdz: "model/vnd.usdz+zip", fbx: "application/octet-stream", obj: "model/obj", stl: "model/stl" };
  var modelImageMimeTypes = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", gif: "image/gif", bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff", tga: "image/x-tga", ktx: "image/ktx", ktx2: "image/ktx2", hdr: "image/vnd.radiance", exr: "image/x-exr" };
  var modelSidecarMimeTypes = { bin: "application/octet-stream", mtl: "text/plain", json: "application/json", zip: "application/zip" };

  function normalizeModelDownloads(downloads, uuid) {
    if (!downloads || !Array.isArray(downloads.list)) {
      var protocolError = runtimeError(null, "PROTOCOL_ERROR", "Rodin returned an invalid download list");
      protocolError.task_uuid = uuid;
      protocolError.downloads = downloads;
      throw protocolError;
    }
    var artifacts = downloads.list.flatMap(function (item, index) {
      if (!item || typeof item.url !== "string" || !item.url.trim() || typeof item.name !== "string" || !item.name.trim()) return [];
      var extension = item.name.split(".").pop().toLowerCase();
      var kind = Object.prototype.hasOwnProperty.call(modelMimeTypes, extension) ? "model"
        : Object.prototype.hasOwnProperty.call(modelImageMimeTypes, extension) ? "image" : "file";
      var mimeTypes = kind === "model" ? modelMimeTypes : kind === "image" ? modelImageMimeTypes : modelSidecarMimeTypes;
      var mime = Object.prototype.hasOwnProperty.call(mimeTypes, extension) ? mimeTypes[extension] : "application/octet-stream";
      return [{ id: uuid + ":" + index, kind: kind, mime_type: mime, name: item.name, url: item.url }];
    });
    if (!artifacts.length) {
      var emptyError = runtimeError(null, "EMPTY_RESULT", "Rodin returned no downloadable files");
      emptyError.task_uuid = uuid;
      emptyError.downloads = downloads;
      throw emptyError;
    }
    return { task_uuid: uuid, artifacts: artifacts, downloads: downloads };
  }

  async function getModelResult(taskUuid, config, signal, expectedFormat) {
    var uuid = typeof taskUuid === "string" ? taskUuid.trim() : "";
    if (!uuid) invalid("A task UUID is required");
    var downloads;
    try {
      downloads = await request("/task/get_download", { task_uuid: uuid }, config, signal);
    } catch (error) {
      error.task_uuid = uuid;
      if (Object.prototype.hasOwnProperty.call(error, "response")) error.downloads = error.response;
      throw error;
    }
    var result = normalizeModelDownloads(downloads, uuid);
    if (typeof expectedFormat === "string" && expectedFormat.trim()) {
      result.requested_format = expectedFormat;
      result.format_matches = result.artifacts.some(function (artifact) { return artifact.name.toLowerCase().endsWith("." + expectedFormat.toLowerCase()); });
    }
    return result;
  }

  async function generateModel(input, settings, config, options, signal) {
    var form = rodinForm(input, settings);
    var operation = rodinOperation(input);
    if (input.model !== undefined) await appendModel(form, input.model, signal);
    for (var image of input.images || []) await appendImage(form, image, signal);
    var submitted = await request("/task/rodin_all_in_one", form, config, signal);
    if (typeof submitted.uuid !== "string" || !submitted.uuid) {
      throw runtimeError(null, "PROTOCOL_ERROR", "Rodin did not return a task UUID");
    }
    var uuid = submitted.uuid;
    try {
      // Let page-owned persistence commit the task identity before polling.
      if (typeof options.onTaskCreated === 'function') await options.onTaskCreated(Object.assign({ task_uuid: uuid }, operation === 'rigging' ? { jobs: submitted.jobs } : {}));
      for (;;) {
        var progress = await request("/task/check_progress/" + encodeURIComponent(uuid), null, config, signal);
        report(options, {
          stage: progress.stage, message: progress.message,
          percent: progress.percentage, percentage: progress.percentage,
        }, uuid);
        if (progress.stage === "Done") break;
        if (["Failed", "Canceled", "Cancelled", "NeedSelection"].indexOf(progress.stage) >= 0) {
          var stopped = runtimeError(progress, "EXECUTION_FAILED", "Rodin task stopped: " + progress.stage);
          stopped.stage = progress.stage;
          throw stopped;
        }
        if (typeof progress.stage !== "string" || !progress.stage) {
          throw runtimeError(null, "PROTOCOL_ERROR", "Rodin did not return task progress");
        }
        await wait(2000, signal);
      }
      return await getModelResult(uuid, config, signal, operation === "rigging" ? settings.geometry_file_format : undefined);
    } catch (error) {
      error.task_uuid = uuid;
      throw error;
    }
  }

  async function editImage(input, config, options, signal) {
    var form = new FormData();
    form.append("prompt", input.prompt);
    form.append("mode", input.mode || "Flare");
    var hasSource = input.source_image !== undefined;
    if (hasSource) await appendImage(form, input.source_image, signal);
    report(options, { stage: hasSource ? "editing" : "generating", message: hasSource ? "Editing image..." : "Generating image..." });
    var result = await request("/task/stylize_image", form, config, signal);
    if (typeof result.image !== "string" || !result.image.trim()) {
      throw runtimeError(null, "EMPTY_RESULT", "Image generation returned no image");
    }
    var url = result.image.startsWith("data:image/") ? result.image : "data:image/png;base64," + result.image;
    var mime = /^data:(image\/[^;,]+);base64,/.exec(url);
    if (!mime) throw runtimeError(null, "PROTOCOL_ERROR", "Image generation returned an invalid image");
    return { artifacts: [{ id: createRequestId(), kind: "image", mime_type: mime[1], name: (hasSource ? "edited-image." : "generated-image.") + (mime[1] === "image/jpeg" ? "jpg" : mime[1].split("/")[1]), url: url }] };
  }

  async function invoke(capability, input, options, lifecycle) {
    var originalOptions = options || {};
    options = Object.assign({}, originalOptions, {
      onProgress: function (progress, context) {
        if (lifecycle.activity) lifecycle.activity.stage = typeof progress.stage === 'string' && progress.stage.trim() ? progress.stage.trim() : null;
        publishInvocations();
        if (typeof originalOptions.onProgress === 'function') originalOptions.onProgress(progress, context);
      },
    });
    var config = await initPromise;
    if (config.manifest.capabilities.indexOf(capability) < 0 ||
        ["image.edit", "rodin.all-in-one", "rodin.request", "video.generate", "llm.ask"].indexOf(capability) < 0) {
      throw runtimeError(null, "CAPABILITY_NOT_FOUND", "Capability is not supported or declared by this App");
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid("input must be an object");
    var settings;
    var pageBody;
    if (capability === "llm.ask") {
      pageBody = llmBody(input);
    } else if (capability === "video.generate") {
      pageBody = videoBody(input);
    } else if (capability === "rodin.request") {
      var customPath = customRequestPath(input.path);
      customRequestQuery(customPath, input.query);
      if (input.method != null && (typeof input.method !== "string" || !input.method.trim())) invalid("rodin.request method must be a non-empty string");
      if (input.responseType != null && ["json", "text", "blob"].indexOf(input.responseType) < 0) invalid("rodin.request responseType must be json, text, or blob");
    } else if (capability === "rodin.all-in-one") {
      var operation = rodinOperation(input);
      if (typeof operation !== "string" || !operation.trim()) invalid("generation_type must be a non-empty string");
      var hasModel = hasRodinModel(input);
      var hasAsset = input.asset_id !== undefined;
      settings = rodinSettings(input.settings, operation === "rigging", hasAsset, operation === "fast_lowpoly",
        !hasModel && !hasAsset && operation !== "edit" ? operation : null, operation);
      if (input.model !== undefined) validateModel(input.model);
      if (input.images !== undefined) {
        if (!Array.isArray(input.images)) invalid("images must be an array");
        Array.from(input.images).forEach(validateImage);
      }
      if (input.animation_files !== undefined && (!Array.isArray(input.animation_files) ||
          !Array.from(input.animation_files).every(function (file) { return typeof Blob !== "undefined" && file instanceof Blob; }))) {
        invalid("animation_files must be an array of Blob/File values");
      }
      // Validate only transport encoding before authorization or any source fetch.
      rodinForm(input, settings);
    } else {
      if (input.source_image !== undefined) validateImage(input.source_image);
      if (typeof input.prompt !== "string" || !input.prompt.trim()) invalid("An image prompt is required");
      if (input.mode != null && ["Stable", "Creative", "High", "Banana", "Kontext", "Flare"].indexOf(input.mode) < 0) invalid("Unsupported image editing mode");
      if ((input.mode || "Flare") !== "Flare" && input.source_image === undefined) invalid("A source image is required for modes other than Flare");
    }
    var timeout = options.timeoutMs == null ? 20 * 60 * 1000 : options.timeoutMs;
    if (!Number.isFinite(timeout) || timeout <= 0) invalid("timeoutMs must be a positive number");
    var controller = new AbortController();
    var timedOut = false;
    var abort = function () { controller.abort(); };
    if (options.signal) {
      if (options.signal.aborted) abort();
      else options.signal.addEventListener("abort", abort, { once: true });
    }
    var timer = setTimeout(function () { timedOut = true; controller.abort(); }, timeout);
    try {
      // Authenticate before reading sources or submitting a potentially billable task.
      await getAccessToken(config, "user-request");
      lifecycle.epoch = accountEpoch;
      await loadAccountInfo().catch(function () {});
      clearTimeout(timer);
      if (capability !== "llm.ask") await confirmCreditCharge(controller.signal);
      if (controller.signal.aborted || lifecycle.epoch !== accountEpoch) throw new DOMException("The operation was aborted", "AbortError");
      timer = setTimeout(function () { timedOut = true; controller.abort(); }, timeout);
      lifecycle.activity ||= beginInvocation(capability, input);
      lifecycle.activity.epoch = accountEpoch;
      publishInvocations();
      if (lifecycle.epoch === accountEpoch && accountState.account) lifecycle.activity.accountId = accountState.account.id;
      lifecycle.credits = creditRevision;
      if (capability === "llm.ask") {
        var answer = await request("/agent/pages/llm", pageBody, config, controller.signal, "POST");
        if (typeof answer.text !== "string" || !answer.text.trim() || typeof answer.truncated !== "boolean") {
          throw runtimeError(null, "PROTOCOL_ERROR", "Invalid Page LLM response");
        }
        return answer;
      }
      if (capability === "video.generate") return await pageVideo("/agent/pages/video", pageBody, config, controller.signal, "POST");
      var result = await (capability === "image.edit"
        ? editImage(input, config, options, controller.signal)
        : capability === "rodin.request"
          ? customRequest(input, config, controller.signal)
          : generateModel(input, settings, config, options, controller.signal));
      return result;
    } catch (error) {
      if (timedOut) {
        var timeoutError = runtimeError(null, "TIMEOUT", "Stopped waiting for the task; it may still be running");
        timeoutError.task_uuid = error.task_uuid;
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", abort);
    }
  }

  // Generic local persistence. Values use IndexedDB structured cloning, so a
  // document and its Blob/File fields can be committed atomically in one set.
  // This layer deliberately knows nothing about tasks, artifacts or workflows.
  async function openStorage(options) {
    options = options || {};
    var appId = options.appId;
    var namespace = options.namespace === undefined ? "workspace" : options.namespace;
    var scope = options.scope === undefined ? "account" : options.scope;
    if (typeof appId !== "string" || !appId.trim() || typeof namespace !== "string" || !namespace.trim() ||
        ["account", "anonymous"].indexOf(scope) < 0 || options.accountId !== undefined) {
      throw runtimeError(null, "INVALID_INPUT", "Storage requires a stable appId, namespace and account or anonymous scope; accountId is SDK-owned");
    }
    await initPromise;
    if (scope === "account" && !accountState.account) await refreshAccount();
    var owner = scope === "account" ? accountState.account && accountState.account.id : null;
    if (scope === "account" && !owner) throw runtimeError(null, "AUTH_REQUIRED", "A verified account is required for storage");
    var db, closed = false, unsubscribe;
    var transactions = new Map();
    function check() {
      if (closed) throw runtimeError(null, "STORAGE_CLOSED", "Open storage again before using it");
      if (scope === "account" && (!accountState.account || accountState.account.id !== owner)) {
        throw runtimeError(null, "AUTH_REQUIRED", "Storage is unavailable until its owning account is verified");
      }
    }
    function abortTransactions(error) {
      transactions.forEach(function (entry, tx) {
        entry.error = error;
        try { tx.abort(); } catch { /* A committed transaction cannot be undone. */ }
      });
    }
    function close() {
      if (closed) return;
      closed = true;
      abortTransactions(runtimeError(null, "STORAGE_CLOSED", "Storage was closed"));
      if (unsubscribe) unsubscribe();
      if (db) db.close();
    }
    if (scope === "account") {
      unsubscribe = subscribeAccount(function (state) {
        if (state.account && state.account.id !== owner) close();
        else if (!state.account) abortTransactions(runtimeError(null, "AUTH_REQUIRED", "Account identity is unresolved"));
      });
    }
    try {
      db = await new Promise(function (resolve, reject) {
        // Origin + this tuple isolate Apps, users and namespaces. Anonymous is
        // a distinct scope even if a real user's ID happens to be 'anonymous'.
        var request = window.indexedDB.open("hyper3d.storage.v1:" + JSON.stringify([appId, scope, owner, namespace]), 1);
        var blocked = false;
        request.onupgradeneeded = function () { request.result.createObjectStore("entries"); };
        request.onsuccess = function () {
          if (blocked || closed) { request.result.close(); reject(runtimeError(null, "STORAGE_CLOSED", "Storage open was interrupted")); }
          else resolve(request.result);
        };
        request.onerror = function () { reject(request.error); };
        request.onblocked = function () {
          blocked = true;
          reject(runtimeError(null, "STORAGE_BLOCKED", "Close other tabs and retry opening storage"));
        };
      });
      check();
      db.onversionchange = close;
    } catch (error) {
      close();
      if (error.code === "AUTH_REQUIRED" || error.code === "STORAGE_CLOSED" || error.code === "STORAGE_BLOCKED") throw error;
      var unavailable = runtimeError(null, "STORAGE_UNAVAILABLE", "Browser storage is unavailable");
      unavailable.cause = error;
      throw unavailable;
    }
    function operation(method, key, value) {
      return new Promise(function (resolve, reject) {
        try { check(); } catch (error) { reject(error); return; }
        if (method !== "clear" && (typeof key !== "string" || !key.trim())) {
          reject(runtimeError(null, "INVALID_INPUT", "Storage key must be a non-empty string")); return;
        }
        var tx, entry = { error: null }, request;
        try {
          tx = db.transaction("entries", method === "get" ? "readonly" : "readwrite");
          transactions.set(tx, entry);
          tx.oncomplete = function () {
            transactions.delete(tx);
            try { check(); resolve(method === "get" ? request.result : undefined); } catch (error) { reject(error); }
          };
          tx.onabort = function () {
            transactions.delete(tx);
            reject(entry.error || tx.error || runtimeError(null, "STORAGE_ABORTED", "Storage transaction was aborted"));
          };
          var entries = tx.objectStore("entries");
          request = method === "put" ? entries.put(value, key) : method === "clear" ? entries.clear() : entries[method](key);
        } catch (error) {
          if (tx) { entry.error = error; try { tx.abort(); } catch { transactions.delete(tx); } }
          reject(error);
        }
      });
    }
    return Object.freeze({
      get: function (key) { return operation("get", key); },
      set: function (key, value) { return operation("put", key, value); },
      remove: function (key) { return operation("delete", key); },
      clear: function () { return operation("clear"); },
      close: close,
    });
  }

  var publicApi = {
    storage: Object.freeze({ open: openStorage }),
    version: SDK_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    invoke: async function (capability, input, options) {
      var lifecycle = { epoch: accountEpoch, credits: creditRevision, activity: null };
      var failure;
      try {
        return await invoke(capability, input, options, lifecycle);
      } catch (error) {
        failure = error;
        // Task failures are independent of account refresh and balance deltas.
        // A response from a replaced account must not surface in its successor.
        if (lifecycle.activity && (lifecycle.epoch === accountEpoch ||
            (lifecycle.activity.accountId && accountState.account && lifecycle.activity.accountId === accountState.account.id) ||
            (error.code === "AUTH_REQUIRED" && !accountToken && accountEpoch === lifecycle.epoch + 1))) {
          emitNotification(taskFailureNotice(error, lifecycle.activity));
        }
        throw error;
      } finally {
        if (lifecycle.activity) activeInvocations.delete(lifecycle.activity.id);
        publishInvocations();
        // Every completion gets a new account request, even validation failures,
        // cancellation and task errors. Never share a pre-completion read here.
        // GetInfo has its own timeout/signal and cannot mask the task result.
        var refresh = refreshAccount(true).then(function () { return true; }, function () { return false; });
        // The App needs an accepted video's ID immediately to persist it before navigation.
        if (failure || capability !== "video.generate") {
          var refreshed = await refresh;
          if (!failure && refreshed && lifecycle.epoch === accountEpoch && accountState.account && lifecycle.credits === creditRevision) {
            emitNotification({ type: "message", text: uiMessages.en.completed, uiKey: "completed", tone: "success" });
          }
        }
      }
    },
    getAccountState: function () { return accountState; },
    subscribeAccount: subscribeAccount,
    getInfo: function () { return refreshAccount(true); },
    notify: notify,
    subscribeNotifications: function (listener) {
      if (typeof listener !== "function") throw new TypeError("Notification listener must be a function");
      notificationListeners.add(listener);
      return function () { notificationListeners.delete(listener); };
    },
    getVideoStatus: async function (uuid, options) {
      var config = await initPromise;
      if (!config.manifest.capabilities.includes("video.generate")) throw runtimeError(null, "CAPABILITY_NOT_FOUND", "Video generation is not declared by this App");
      if (typeof uuid !== "string" || !/^[A-Za-z0-9_-]+$/.test(uuid)) invalid("A video task ID is required");
      return pageVideo("/agent/pages/video/" + encodeURIComponent(uuid), null, config, options && options.signal, "GET");
    },
    getTaskStatus: async function (taskUuid, options) {
      var config = await initPromise;
      if (config.manifest.capabilities.indexOf("rodin.all-in-one") < 0) {
        throw runtimeError(null, "CAPABILITY_NOT_FOUND", "Rodin is not declared by this App");
      }
      if (typeof taskUuid !== "string" || !taskUuid.trim()) invalid("A task UUID is required");
      return request("/task/check_progress/" + encodeURIComponent(taskUuid.trim()), null, config, options && options.signal);
    },
    getTaskResult: async function (taskUuid, options) {
      var config = await initPromise;
      if (config.manifest.capabilities.indexOf("rodin.all-in-one") < 0) {
        throw runtimeError(null, "CAPABILITY_NOT_FOUND", "Rodin is not declared by this App");
      }
      var format = options && options.geometry_file_format;
      if (format !== undefined && (typeof format !== "string" || !format.trim())) invalid("Result geometry_file_format must be a non-empty string");
      return getModelResult(taskUuid, config, options && options.signal, format);
    },
    authenticate: function () {
      if (!authenticationFlight) {
        authenticationFlight = (async function () {
          var config = await initPromise;
          if (accountState.recovery === "authorize") {
            // A user gesture is required to restart authorization. Do not loop
            // through silent refresh again after the server rejected its result.
            var epoch = accountEpoch;
            var provider = config.authProvider;
            var token = provider && typeof provider.requestAccessToken === "function"
              ? await provider.requestAccessToken({ capabilities: config.manifest.capabilities.slice(), reason: "reauthorize" }) : null;
            if (epoch !== accountEpoch) return;
            if (!token) {
              notifyAuthRequired(config, "reauthorize");
              throw runtimeError(null, "AUTH_REQUIRED", "Complete authorization to continue");
            }
            ++authReadSequence;
            observeToken(token);
            publishAccount("signed-in", null, { status: "idle", recovery: null, updatedAt: null });
          } else {
            await getAccessToken(config, "user-request");
          }
          await loadAccountInfo().catch(function () {});
        })().finally(function () { authenticationFlight = null; });
      }
      return authenticationFlight;
    },
    ready: function () {
      return initPromise.then(function () {
        return publicApi;
      });
    },
  };
  Object.defineProperty(publicApi, "transport", {
    enumerable: true,
    get: function () {
      return runtime && runtime.transport;
    },
  });
  Object.freeze(publicApi);
  Object.defineProperty(window, "hyper3d", {
    configurable: false,
    enumerable: true,
    value: publicApi,
    writable: false,
  });
  Object.defineProperty(window, "Hyper3D", {
    configurable: false,
    enumerable: true,
    value: publicApi,
    writable: false,
  });

  initPromise.catch(function () { observeToken(null); });
  window.addEventListener("focus", refreshVisibleAccount);
  window.addEventListener("pageshow", refreshVisibleAccount);
  window.addEventListener("storage", refreshVisibleAccount);
  if (typeof document.addEventListener === "function") document.addEventListener("visibilitychange", refreshVisibleAccount);

  function injectedAuthProvider(accessToken, port) {
    var rejectedToken;
    var pending = new Map();
    if (port) port.onmessage = function (event) {
      var message = event.data;
      if (!message || message.type !== AUTH_RESPONSE || !pending.has(message.id)) return;
      var complete = pending.get(message.id);
      pending.delete(message.id);
      complete(typeof message.accessToken === "string" ? message.accessToken : null);
    };

    return {
      peekAccessToken: function () { return this.getAccessToken(); },
      getAccessToken: async function () {
        if (port) {
          accessToken = await new Promise(function (resolve, reject) {
            var id = createRequestId();
            var timer = setTimeout(function () {
              pending.delete(id);
              reject(runtimeError(null, "AUTH_HOST_UNAVAILABLE", "The host did not respond; reload the App to reconnect"));
            }, 5000);
            pending.set(id, function (token) { clearTimeout(timer); resolve(token); });
            port.postMessage({ type: AUTH_REQUEST, id: id });
          });
        }
        return accessToken && accessToken !== rejectedToken ? accessToken : null;
      },
      requestAccessToken: function () {
        return null;
      },
      invalidateAccessToken: function (token) { rejectedToken = token || accessToken; },
    };
  }

  function publishedAuthProvider(helper) {
    if (!helper || typeof helper.getAccessToken !== "function" || typeof helper.connect !== "function") return null;
    var rejectedToken;
    var currentToken;
    return {
      peekAccessToken: async function () {
        if (typeof helper.peekAccessToken !== "function") return null;
        currentToken = await helper.peekAccessToken();
        return currentToken && currentToken !== rejectedToken ? currentToken : null;
      },
      getAccessToken: async function () {
        try { currentToken = await helper.getAccessToken(); }
        catch (error) {
          if (error.message === "Connect Rodin first.") return null;
          if (error.code === "AUTH_REQUIRED" || error.message === "Please connect Rodin again.") {
            throw runtimeError(null, "AUTH_REQUIRED", "Authorization has expired");
          }
          throw error;
        }
        return currentToken && currentToken !== rejectedToken ? currentToken : null;
      },
      requestAccessToken: async function () {
        if (window.parent !== window) throw runtimeError(null, "AUTH_REQUIRED", "Open this App in a new tab to connect");
        await helper.connect();
        throw runtimeError(null, "AUTH_REDIRECTING", "Redirecting to Rodin authorization");
      },
      invalidateAccessToken: async function (token) {
        rejectedToken = token || currentToken;
        if (typeof helper.invalidateAccessToken === "function") await helper.invalidateAccessToken(rejectedToken);
      },
    };
  }

  function initializeDirect(
    manifest,
    apiBaseUrl,
    authProvider,
    notificationPort
  ) {
    if (runtime) return;
    runtime = {
      apiBaseUrl: apiBaseUrl,
      authProvider: authProvider,
      manifest: manifest,
      notificationPort: notificationPort || null,
      transport: DIRECT_TRANSPORT,
    };
    if (runtime.notificationPort) runtime.notificationPort.start();
    resolveInit(runtime);
    refreshAccount().catch(function () {});
  }

  async function initializeStandalone(manifest, runtimeConfig) {
    var authProvider = window.__hyper3dRuntimeAuth || publishedAuthProvider(window.Hyper3DAuth);
    try {
      delete window.__hyper3dRuntimeAuth;
    } catch {
      // A non-configurable OAuth provider remains hidden by convention.
    }
    try {
      if (!authProvider && manifest.auth !== "none" && runtimeConfig.oauth) {
        authProvider = createOAuthProvider(runtimeConfig.oauth);
        await authProvider.initialize();
      }
    } catch (error) {
      rejectInit(error);
      return;
    }
    initializeDirect(
      manifest,
      runtimeConfig.apiBaseUrl,
      authProvider,
      null
    );
  }

  function startRuntime() {
    if (!document.querySelector('script[type="' + MANIFEST_TYPE + '"]')) {
      initializeDirect({ version: PROTOCOL_VERSION, auth: "none", capabilities: [] }, DEFAULT_API_BASE_URL, null, null);
      return;
    }
    var manifest = readManifest();
    if (!manifest) {
      rejectInit(
        runtimeError(
          null,
          "PROTOCOL_ERROR",
          "Artifact runtime manifest is missing or invalid"
        )
      );
      return;
    }

    var runtimeConfig = readRuntimeConfig();
    if (window.parent === window) {
      initializeStandalone(manifest, runtimeConfig);
      return;
    }

    var nonce =
      globalThis.crypto &&
      typeof globalThis.crypto.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : createRequestId();
    var retryId;
    function stopHandshake() {
      clearTimeout(timeoutId);
      clearTimeout(retryId);
      window.removeEventListener("message", onInit);
    }
    var timeoutId = setTimeout(function () {
      stopHandshake();
      // A missing host connection is not evidence that the user is signed out.
      // External embeds may still use their explicitly configured standalone auth.
      if (manifest.auth !== "none" && !window.__hyper3dRuntimeAuth &&
          !publishedAuthProvider(window.Hyper3DAuth) && !runtimeConfig.oauth) {
        rejectInit(runtimeError(null, "AUTH_HOST_UNAVAILABLE", "The host did not respond; reload the App to reconnect"));
        return;
      }
      initializeStandalone(manifest, runtimeConfig);
    }, runtimeConfig.hostHandshakeTimeoutMs);

    function onInit(event) {
      var message = event.data;
      if (
        event.source !== window.parent ||
        !message ||
        message.type !== INIT ||
        message.nonce !== nonce ||
        message.transport !== DIRECT_TRANSPORT
      ) {
        return;
      }
      if (message.protocolVersion !== PROTOCOL_VERSION) {
        stopHandshake();
        rejectInit(
          runtimeError(
            null,
            "PROTOCOL_ERROR",
            "Artifact runtime protocol version is incompatible"
          )
        );
        return;
      }

      var apiBaseUrl = normalizeApiBaseUrl(message.apiBaseUrl);
      if (!apiBaseUrl) {
        stopHandshake();
        rejectInit(
          runtimeError(
            null,
            "PROTOCOL_ERROR",
            "Artifact runtime URL is invalid"
          )
        );
        return;
      }

      stopHandshake();
      hostSiteOrigin = officialSiteOrigin(message.siteOrigin);
      if (hostSiteOrigin && updateAttributionSite) updateAttributionSite(hostSiteOrigin);
      var port = event.ports && event.ports[0];
      initializeDirect(
        manifest,
        apiBaseUrl,
        injectedAuthProvider(message.accessToken, message.authChannel === true ? port : null),
        port
      );
    }

    function requestHost() {
      window.parent.postMessage(
        {
          type: READY,
          nonce: nonce,
          manifest: manifest,
          sdkVersion: SDK_VERSION,
          transports: [DIRECT_TRANSPORT],
        },
        "*"
      );
      retryId = setTimeout(requestHost, 500);
    }
    window.addEventListener("message", onInit);
    requestHost();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startRuntime, { once: true });
  } else {
    startRuntime();
  }

  // Top-layer order follows opening order, not z-index. Reopen the manual
  // popover after page overlays open; keep it inside the active modal so it
  // remains interactive instead of inheriting the rest of the page's inertness.
  function mountAttributionSurface(host) {
    const modals = [];
    let queued = false;
    const topLayer = typeof host.showPopover === 'function';
    if (topLayer) host.setAttribute('popover', 'manual');

    function rememberModal(element) {
      if (element.localName !== 'dialog' || !element.matches(':modal')) return;
      const index = modals.indexOf(element);
      if (index !== -1) modals.splice(index, 1);
      modals.push(element);
    }

    function promote() {
      queued = false;
      for (let index = modals.length - 1; index >= 0; index--) {
        if (!modals[index].isConnected || !modals[index].matches(':modal')) modals.splice(index, 1);
      }
      const parent = modals[modals.length - 1] || document.fullscreenElement || document.body;
      const focused = host.shadowRoot.activeElement;
      if (host.parentElement !== parent) parent.append(host);
      if (topLayer) {
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover();
      }
      if (focused && host.shadowRoot.activeElement !== focused) focused.focus({ preventScroll: true });
    }

    function schedule() {
      if (queued) return;
      queued = true;
      queueMicrotask(promote);
    }

    function overlayToggled(event) {
      if (event.target === host) return;
      // beforetoggle runs before :modal/:popover-open changes. Defer until
      // the native open/close algorithm completes, including canceled opens.
      queueMicrotask(() => { rememberModal(event.target); schedule(); });
    }

    document.querySelectorAll('dialog[open]').forEach(rememberModal);
    document.addEventListener('beforetoggle', overlayToggled, true);
    document.addEventListener('toggle', overlayToggled, true);
    document.addEventListener('fullscreenchange', schedule);
    // Older dialog implementations do not emit toggle events. The open
    // attribute also handles close/removal while the watermark is a child.
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes' && record.target.localName === 'dialog') {
          rememberModal(record.target);
          schedule();
        }
      }
      if (!host.isConnected) schedule();
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    promote();
  }

  // Pointer gesture and placement belong to the SDK surface, not individual
  // generated Apps. Never invoke account actions or settle consent from a drag.
  function mountAttributionDrag(host, root, onInteraction) {
    const key = 'hyper3d.watermark-position.v1';
    const bar = root.querySelector('.h3d-attribution__bar');
    const panels = [...root.querySelectorAll('.h3d-attribution__panel, .h3d-attribution__panels')];
    const positionStyle = document.createElement('style');
    host.shadowRoot.append(positionStyle);
    const safeArea = document.createElement('span');
    safeArea.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    root.append(safeArea);
    let position = null;
    let gesture = null;
    let suppressClick = false;
    try {
      const saved = JSON.parse(window.localStorage.getItem(key));
      if (saved && [saved.x, saved.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) position = { x: saved.x, y: saved.y };
    } catch { /* Invalid/blocked storage uses the default bottom-right position. */ }

    const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
    function bounds() {
      const viewport = window.visualViewport;
      const safe = window.getComputedStyle(safeArea);
      const left = (viewport ? viewport.offsetLeft : 0) + Math.max(12, parseFloat(safe.paddingLeft) || 0);
      const top = (viewport ? viewport.offsetTop : 0) + Math.max(12, parseFloat(safe.paddingTop) || 0);
      const right = (viewport ? viewport.offsetLeft + viewport.width : window.innerWidth) - Math.max(12, parseFloat(safe.paddingRight) || 0);
      const bottom = (viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - Math.max(12, parseFloat(safe.paddingBottom) || 0);
      return { left, top, right, bottom };
    }
    function place(x, y) {
      // Shadow-host !important keeps generated-page CSS from overriding position.
      const css = `:host { inset:${y}px auto auto ${x}px !important; }`;
      if (positionStyle.textContent !== css) positionStyle.textContent = css;
    }
    function layout() {
      const area = bounds();
      let rect = bar.getBoundingClientRect();
      if (position) {
        place(area.left + position.x * Math.max(0, area.right - area.left - rect.width),
          area.top + position.y * Math.max(0, area.bottom - area.top - rect.height));
        rect = bar.getBoundingClientRect();
      }
      panels.forEach(panel => {
        if (panel.hidden) return;
        panel.style.width = `${Math.min(280, Math.max(0, area.right - area.left))}px`;
        const width = panel.getBoundingClientRect().width;
        panel.style.left = 'auto';
        // Anchor to the right edge so expansion animations cannot briefly
        // separate the panel from the bar between ResizeObserver callbacks.
        panel.style.right = `${rect.right - clamp(rect.right - width, area.left, area.right - width) - width}px`;
        const above = Math.max(0, rect.top - area.top - 10);
        const below = Math.max(0, area.bottom - rect.bottom - 10);
        const naturalHeight = panel.scrollHeight + 2;
        const down = naturalHeight > above && below > above;
        panel.style.top = down ? 'calc(100% + 10px)' : 'auto';
        panel.style.bottom = down ? 'auto' : 'calc(100% + 10px)';
        panel.style.maxHeight = `${down ? below : above}px`;
      });
    }
    function save() {
      try {
        if (position) window.localStorage.setItem(key, JSON.stringify(position));
        else window.localStorage.removeItem(key);
      } catch { /* Keep the current position for this page. */ }
    }
    function finish(event) {
      if (!gesture || (event.pointerId !== undefined && event.pointerId !== gesture.id)) return;
      const previous = gesture;
      gesture = null;
      if (previous.dragging) { suppressClick = true; save(); }
      root.removeAttribute('data-dragging');
      root.removeAttribute('data-pointer-held');
      if (bar.hasPointerCapture(previous.id)) bar.releasePointerCapture(previous.id);
      onInteraction();
      layout();
    }
    bar.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      suppressClick = false;
      root.setAttribute('data-pointer-held', '');
      onInteraction();
      const rect = bar.getBoundingClientRect();
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, threshold: event.pointerType === 'touch' ? 10 : 6, dragging: false };
    });
    document.addEventListener('pointermove', event => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.dragging) {
        if (Math.hypot(dx, dy) <= gesture.threshold) return;
        gesture.dragging = true;
        root.setAttribute('data-dragging', '');
        bar.setPointerCapture(event.pointerId);
      }
      event.preventDefault();
      const area = bounds();
      const rect = bar.getBoundingClientRect();
      const width = Math.max(0, area.right - area.left - rect.width);
      const height = Math.max(0, area.bottom - area.top - rect.height);
      const x = clamp(gesture.left + dx, area.left, area.left + width);
      const y = clamp(gesture.top + dy, area.top, area.top + height);
      position = { x: width ? (x - area.left) / width : 0, y: height ? (y - area.top) / height : 0 };
      place(x, y);
    }, { capture: true, passive: false });
    document.addEventListener('pointerup', finish, true);
    document.addEventListener('pointercancel', finish, true);
    bar.addEventListener('lostpointercapture', finish);
    window.addEventListener('blur', finish);
    bar.addEventListener('dragstart', event => event.preventDefault());
    // Capture before either the account handler or the anchor's native navigation.
    bar.addEventListener('click', event => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    window.addEventListener('resize', layout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', layout);
      window.visualViewport.addEventListener('scroll', layout);
    }
    if (window.ResizeObserver) {
      const observer = new window.ResizeObserver(layout);
      [bar, ...panels].forEach(element => observer.observe(element));
    }
    layout();
    return {
      layout,
      reset() { position = null; positionStyle.textContent = ''; save(); layout(); },
    };
  }

  // Attribution UI: one isolated surface shared by all generated pages.
  function mountAttribution() {
    // Retire the standalone script's text badge before applying the duplicate
    // guard. Its marker is shared with this SDK but its light-DOM UI is not.
    let removedLegacy = false;
    for (const badge of document.querySelectorAll('[data-hyper3d-attribution].hyper3d-attribution')) {
      if (badge.shadowRoot || !badge.querySelector('.hyper3d-attribution__brand')) continue;
      badge.remove();
      removedLegacy = true;
    }
    if (removedLegacy) document.querySelector('style#hyper3d-attribution-style')?.remove();
    if (document.querySelector('[data-hyper3d-attribution]')) return;
    let favicon = document.querySelector('link[data-hyper3d-favicon]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.setAttribute('data-hyper3d-favicon', '');
      favicon.setAttribute('rel', 'icon');
      document.head.append(favicon);
    }
    const runtimeConfig = readJsonScript(CONFIG_TYPE);
    let siteOrigin = hostSiteOrigin ||
      officialSiteOrigin(runtimeConfig?.siteOrigin) ||
      officialSiteOrigin(window.location.href) ||
      officialSiteOrigin(document.referrer) ||
      DEFAULT_SITE_ORIGIN;
    favicon.setAttribute('href', siteOrigin + '/favicon.ico');
    const style = document.createElement('style');
    style.id = 'hyper3d-attribution-style';
    style.textContent = `
      :host { all:initial !important; position:fixed !important; inset:auto max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) auto !important; display:block !important; width:max-content !important; height:auto !important; margin:0 !important; padding:0 !important; border:0 !important; z-index:2147483647 !important; direction:ltr !important; unicode-bidi:normal !important; writing-mode:horizontal-tb !important; color-scheme:normal !important; }
      :host::backdrop { display:none !important; }
      .h3d-attribution { all:initial; position:relative; display:block; font:500 11px/1.4 Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; color:#eee9f7; direction:ltr; unicode-bidi:normal; }
      .h3d-attribution * { box-sizing:border-box; }
      .h3d-attribution [hidden] { display:none !important; }
      .h3d-attribution__bar { display:flex; align-items:center; height:40px; transition:height 280ms ease,border-radius 280ms ease; border:1px solid #ffffff1f; border-radius:12px; background:linear-gradient(180deg,rgba(31,33,43,.88),rgba(15,17,24,.84)); box-shadow:0 8px 24px #0003; backdrop-filter:blur(14px) saturate(130%); -webkit-backdrop-filter:blur(14px) saturate(130%); }
      .h3d-attribution__bar, .h3d-attribution__bar * { cursor:grab; touch-action:none; user-select:none; -webkit-user-select:none; }
      .h3d-attribution[data-dragging] .h3d-attribution__bar, .h3d-attribution[data-dragging] .h3d-attribution__bar * { cursor:grabbing; transition:none; }
      .h3d-attribution[data-dragging] :is(.h3d-attribution__panel,.h3d-attribution__panels) { visibility:hidden; pointer-events:none; }
      .h3d-attribution[data-state="standard"] .h3d-attribution__bar { height:30px; border-radius:10px; }
      .h3d-attribution__slot { position:relative; width:148px; height:100%; flex-shrink:0; transition:width 280ms ease; }
      .h3d-attribution__brand { display:flex; justify-content:center; height:100%; align-items:center; padding:0 8px; border-radius:9px; text-decoration:none; white-space:nowrap; color:#fff9; transition:background 160ms ease,color 160ms ease; }
      .h3d-attribution__prefix { max-width:60px; margin-right:5px; overflow:hidden; opacity:1; transition:max-width 280ms ease,margin-right 280ms ease,opacity 180ms ease; }
      .h3d-attribution__account-shell { height:100%; flex-shrink:0; width:var(--account-width,0px); overflow:hidden; opacity:1; transition:width 280ms ease,opacity 180ms ease; }
      .h3d-attribution[data-compact] .h3d-attribution__bar { height:30px; border-radius:10px; }
      .h3d-attribution[data-compact] .h3d-attribution__account-shell { height:100%; flex-shrink:0; width:0; opacity:0; }
      .h3d-attribution[data-compact] .h3d-attribution__slot { width:89px; }
      .h3d-attribution[data-compact] .h3d-attribution__prefix { max-width:0; margin-right:0; opacity:0; }
      .h3d-attribution__brand-mark { display:flex; align-items:center; gap:3px; flex-shrink:0; }
      .h3d-attribution__brand-icon { display:block; width:14px; height:14px; flex-shrink:0; }
      .h3d-attribution__logo { display:block; width:52px; height:auto; flex-shrink:0; }
      .h3d-attribution__brand:hover { color:#fff; background:#ffffff0c; }
      .h3d-attribution__brand:active { background:#ffffff18; }
      .h3d-attribution__account { display:flex; width:max-content; align-items:center; gap:8px; padding:0 11px 0 7px; border-right:1px solid #ffffff24; white-space:nowrap; }
      .h3d-attribution__avatar { position:relative; display:grid; place-items:center; width:25px; height:25px; flex-shrink:0; overflow:hidden; border-radius:50%; background:#bca6ee; color:#302444; font-weight:650; box-shadow:0 0 0 1px #ffffff29; }
      .h3d-control { appearance:none; border:1px solid #ffffff24; border-radius:8px; padding:7px 14px; background:#ffffff0a; color:inherit; font:inherit; font-weight:600; cursor:pointer; transition:background 160ms ease; }
      .h3d-control:hover { background:#ffffff18; }
      .h3d-control:active { background:#ffffff28; }
      .h3d-control[data-variant="primary"] { background:#b99aff; color:#21162f; border-color:transparent; }
      .h3d-control[data-variant="primary"]:hover { background:#cbb3ff; }
      .h3d-control[data-variant="primary"]:active { background:#a783ed; }
      .h3d-control.h3d-attribution__account { height:100%; padding:0 11px 0 7px; border:0; border-right:1px solid #ffffff24; border-radius:11px 0 0 11px; background:transparent; }
      .h3d-control.h3d-attribution__account:hover { background:#ffffff0c; }
      .h3d-control.h3d-attribution__account:active { background:#ffffff18; }
      .h3d-control.h3d-attribution__account:focus-visible { outline-offset:-3px; }
      .h3d-attribution__bar :is(a,button), .h3d-attribution__bar :is(a,button) * { cursor:pointer; }
      .h3d-attribution :is(button,input,select,a):focus-visible { outline:2px solid #c7aaff; outline-offset:3px; }
      .h3d-option { display:flex; align-items:flex-start; gap:9px; cursor:pointer; font-size:12px; line-height:1.5; }
      .h3d-option input { flex-shrink:0; width:15px; height:15px; margin:2px 0 0; accent-color:#b99aff; cursor:pointer; }
      .h3d-field { display:grid; grid-template-columns:auto minmax(0,1fr); align-items:center; gap:12px; margin-bottom:14px; font-size:12px; }
      .h3d-field select { appearance:none; width:100%; min-width:0; padding:7px 32px 7px 10px; border:1px solid #ffffff22; border-radius:8px; background:#262631 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='m3 4.5 3 3 3-3' fill='none' stroke='%23bdb4ca' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 11px center; color:#eee9f7; font:inherit; color-scheme:dark; cursor:pointer; }
      .h3d-field select:hover { border-color:#b99aff; }
      .h3d-attribution__panel { position:absolute; bottom:calc(100% + 10px); right:0; width:min(280px,calc(100vw - 24px - env(safe-area-inset-right))); max-height:calc(100dvh - 80px - env(safe-area-inset-bottom)); overflow:auto; padding:14px; border:1px solid #ffffff1f; border-radius:12px; background:linear-gradient(150deg,#252631,#1b1c25); box-shadow:0 8px 28px #0004; font-size:12px; overflow-wrap:anywhere; overscroll-behavior:contain; }
      .h3d-attribution__panel h2 { margin:0; color:#f6f2ff; font-size:13px; line-height:1.4; font-weight:600; }
      .h3d-attribution__panel p { margin:6px 0 12px; color:#aaa5b7; font-size:11px; line-height:1.5; }
      .h3d-attribution__panel-actions { display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; margin-top:12px; }
      .h3d-reset-position { display:block; width:100%; margin-top:12px; padding:8px 0 0; border:0; border-top:1px solid #ffffff14; border-radius:0; background:transparent; text-align:left; font-size:11px; font-weight:400; color:#b9b2c7; }
      .h3d-reset-position:hover { background:transparent; color:#eee5ff; }
      .h3d-panel-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:-3px -3px 0 0; }
      .h3d-icon-control { display:grid; place-items:center; width:28px; height:28px; flex-shrink:0; padding:0; border:0; border-radius:6px; background:transparent; font-size:18px; font-weight:400; color:#a9a2b7; }
      #h3d-settings .h3d-option { align-items:center; justify-content:space-between; gap:12px; }
      #h3d-settings .h3d-option input { order:1; appearance:none; width:28px; height:16px; margin:0; border:1px solid #ffffff30; border-radius:10px; background:#ffffff12; position:relative; transition:background 160ms ease; }
      #h3d-settings .h3d-option input::after { content:""; position:absolute; top:2px; left:2px; width:10px; height:10px; border-radius:50%; background:#b2aabc; transition:transform 160ms ease; }
      #h3d-settings .h3d-option input:checked { background:#b99aff; border-color:#b99aff; }
      #h3d-settings .h3d-option input:checked::after { transform:translateX(12px); background:#261d33; }
      .h3d-attribution__avatar img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
      .h3d-attribution__balance { display:flex; align-items:center; gap:4px; font-size:12px; font-weight:600; font-variant-numeric:tabular-nums; }
      .h3d-attribution svg { width:14px; height:14px; fill:#AF87FF; flex-shrink:0; }
      .h3d-attribution a:focus-visible { outline:2px solid #b79aef; outline-offset:3px; }
      .h3d-attribution__panels { position:absolute; right:0; bottom:calc(100% + 8px); display:flex; flex-direction:column; gap:6px; width:280px; max-width:calc(100vw - 24px); max-height:calc(100dvh - 84px); overflow:auto; overscroll-behavior:contain; }
      .h3d-attribution[data-panel-open] .h3d-attribution__panels { visibility:hidden; pointer-events:none; }
      .h3d-attribution__recovery, .h3d-attribution__notice { padding:12px; border:1px solid #ffffff1f; border-radius:12px; background:linear-gradient(150deg,#252631,#1b1c25); box-shadow:0 8px 28px #0004; }
      .h3d-attribution__recovery-text { margin:0 0 10px; font-size:12px; line-height:1.5; overflow-wrap:anywhere; }
      .h3d-attribution__action { appearance:none; display:inline-flex; justify-content:center; align-items:center; min-height:30px; padding:5px 9px; border:1px solid #b79aef55; border-radius:7px; background:#b79aef20; color:#e6d9ff; font-family:inherit; font-size:11px; font-weight:500; line-height:1.5; cursor:pointer; text-decoration:none; }
      .h3d-attribution__action:hover { background:#b79aef35; }
      .h3d-attribution__action:active { background:#b79aef50; }
      .h3d-attribution__action:disabled { opacity:.6; cursor:wait; }
      .h3d-attribution__action[data-variant="secondary"] { background:transparent; border-color:#ffffff26; color:#ccc6d6; }
      .h3d-attribution__action[data-variant="secondary"]:hover { background:#ffffff12; }
      .h3d-attribution__notice-header { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:-4px -4px 6px 0; }
      .h3d-attribution__notice-label { flex:1; color:#bdb4ca; font-size:11px; }
      .h3d-attribution__dismiss { min-width:28px; min-height:28px; padding:0; font-size:20px; border-color:transparent !important; }
      .h3d-attribution__notice-title { margin:0 0 5px; font-size:13px; font-weight:600; color:#f5eafa; }
      .h3d-attribution__notice-body, .h3d-attribution__notice-feedback { margin:0 0 9px; font-size:12px; line-height:1.5; color:#c9c3d3; overflow-wrap:anywhere; white-space:pre-line; }
      .h3d-attribution__notice-task { margin:0 0 9px; font-size:10px; color:#aaa1b8; overflow-wrap:anywhere; user-select:text; }
      .h3d-attribution__notice-actions { display:flex; flex-wrap:wrap; gap:6px; }
      .h3d-attribution .h3d-attribution__notice-countdown { display:block; width:12px; height:12px; fill:none; stroke:#ffffff20; stroke-width:1.5; transform:rotate(-90deg); }
      .h3d-attribution__notice-countdown-progress { stroke:#a99abb; }
      .h3d-attribution__notice-feedback:empty { display:none; }
      .h3d-attribution[data-message] .h3d-attribution__brand, .h3d-attribution[data-running] .h3d-attribution__brand { visibility:hidden; }
      .h3d-attribution[data-running] .h3d-attribution__message { visibility:hidden; }
      .h3d-attribution__message { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:0 10px; color:#d5c7e8; font-size:11px; font-weight:500; }
      .h3d-attribution__message span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .h3d-attribution__message[data-tone="success"] { color:#bbd4c5; }
      .h3d-attribution__message[data-tone="error"] { color:#e1b6b6; }
      .h3d-attribution__live { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
      .h3d-attribution__activity { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; gap:5px; padding:0 9px; overflow:hidden; border-radius:0 9px 9px 0; color:#e0d5f2; }
      .h3d-attribution__spinner { width:11px; height:11px; flex-shrink:0; border:1.5px solid #b79aef40; border-top-color:#c8aaff; border-radius:50%; animation:h3d-attribution-spin 900ms linear infinite; }
      .h3d-attribution__activity-label { font-size:10px; min-width:0; max-width:calc(100% - 20px); flex:0 1 auto; overflow:hidden; text-align:center; text-overflow:ellipsis; white-space:nowrap; }
      @keyframes h3d-attribution-spin { to { transform:rotate(360deg); } }
      @keyframes h3d-credit-confirmation-attention {
        0% { opacity:.76; transform:translateY(6px) scale(.97); box-shadow:0 8px 28px #0004,0 0 0 0 #b99aff00; }
        65% { opacity:1; transform:translateY(0) scale(1); box-shadow:0 8px 28px #0004,0 0 0 5px #b99aff22; }
        100% { opacity:1; transform:translateY(0) scale(1); box-shadow:0 8px 28px #0004,0 0 0 0 #b99aff00; }
      }
      #h3d-credit-confirmation[data-credit-attention] { animation:h3d-credit-confirmation-attention 360ms cubic-bezier(.2,.8,.2,1); }
      @media(prefers-reduced-motion:reduce) { .h3d-attribution * { transition:none !important; } .h3d-attribution__spinner, #h3d-credit-confirmation[data-credit-attention] { animation:none; } }
    `;
    const host = document.createElement('hyper3d-attribution');
    host.setAttribute('data-hyper3d-attribution', '');
    const shadow = host.attachShadow({ mode: 'open' });
    const root = document.createElement('aside');
    root.className = 'h3d-attribution';
    root.setAttribute('aria-label', 'Hyper3D');
    root.innerHTML = `
      <div class="h3d-attribution__panels">
      <div class="h3d-attribution__recovery" hidden>
        <p class="h3d-attribution__recovery-text" role="status" aria-live="polite"></p>
        <button class="h3d-attribution__action h3d-attribution__recovery-action" type="button"></button>
      </div>
      <section class="h3d-attribution__notice" aria-label="Task notification" hidden>
        <div class="h3d-attribution__notice-header"><span class="h3d-attribution__notice-label"></span><svg class="h3d-attribution__notice-countdown" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><circle class="h3d-attribution__notice-countdown-progress" cx="8" cy="8" r="6" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0"/></svg><button class="h3d-attribution__action h3d-attribution__dismiss" data-variant="secondary" type="button" aria-label="Dismiss notification">×</button></div>
        <div role="status" aria-live="polite" aria-atomic="true">
          <h2 class="h3d-attribution__notice-title"></h2>
          <p class="h3d-attribution__notice-body"></p>
        </div>
        <p class="h3d-attribution__notice-task" hidden></p>
        <p class="h3d-attribution__notice-feedback" role="status" aria-live="polite"></p>
        <div class="h3d-attribution__notice-actions"></div>
      </section>
      </div>
      <section class="h3d-attribution__panel" id="h3d-settings" role="dialog" aria-labelledby="h3d-settings-title" hidden>
        <div class="h3d-panel-heading"><h2 id="h3d-settings-title" data-h3d-i18n="settings">Settings</h2><button type="button" class="h3d-control h3d-icon-control h3d-settings-close" aria-label="Done">×</button></div>
        <p data-h3d-i18n="settingsDescription">Manage preferences for this App in this browser.</p>
        <label class="h3d-field"><span data-h3d-i18n="language">Language</span><select class="h3d-language"><option value="system" data-h3d-i18n="system">Follow system</option></select></label>
        <label class="h3d-option"><input type="checkbox" class="h3d-credit-confirmation"><span data-h3d-i18n="creditConfirmation">Require credit confirmation</span></label>
        <button type="button" class="h3d-control h3d-reset-position" data-h3d-i18n="resetPosition">Reset watermark position</button>
      </section>
      <section class="h3d-attribution__panel" id="h3d-credit-confirmation" role="dialog" aria-labelledby="h3d-credit-title" aria-describedby="h3d-credit-description" hidden>
        <h2 id="h3d-credit-title" data-h3d-i18n="confirmTitle">Confirm credit usage</h2>
        <p id="h3d-credit-description" data-h3d-i18n="confirmDescription">This action will use Credits from your account. The amount depends on the operation and settings. Continue?</p>
        <label class="h3d-option"><input type="checkbox" class="h3d-dont-ask"><span data-h3d-i18n="dontAsk">Don’t ask again</span></label>
        <div class="h3d-attribution__panel-actions">
          <button type="button" class="h3d-control h3d-credit-cancel" data-h3d-i18n="cancel">Cancel</button>
          <button type="button" class="h3d-control h3d-credit-ok" data-variant="primary" data-h3d-i18n="ok">OK</button>
        </div>
      </section>
      <div class="h3d-attribution__bar">
        <div class="h3d-attribution__account-shell" hidden><button type="button" class="h3d-control h3d-attribution__account" aria-haspopup="dialog" aria-controls="h3d-settings" aria-expanded="false" hidden></button></div>
        <div class="h3d-attribution__slot">
      <div class="h3d-attribution__activity" hidden aria-label="Running tasks">
        <span class="h3d-attribution__spinner" aria-hidden="true"></span>
        <span class="h3d-attribution__activity-label"></span>
      </div>
        <a class="h3d-attribution__brand" lang="en" translate="no" target="_blank" rel="noopener noreferrer" aria-label="Made with Hyper3D — opens in a new tab"><span class="h3d-attribution__prefix">Made with</span><span class="h3d-attribution__brand-mark"><img class="h3d-attribution__brand-icon" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAolBMVEUAAAD///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////8ELnaCAAAANXRSTlMA/Ab49g8KcxMs8uau0aOEXurFurWpPDLiikg/GO7MVN3Zsph+JyK/bWZPQjccyZ6Teo9/am+3IZ0AAALlSURBVFjD5ZbpduIwDIWlrGQBGkjCTtkpdF/u+7/aNBCwHRuGtP9mvj+c44Mu0rUkTP8y1m+C88WEwfPhD1UebJTMfqLQc8AoYad+4S0wBLyoGx8xVLx68Tajwn2teGZUGVAN+oxfCbQYOvsa9wcdBt2OzfhVBSsYeDmaa93SkGA9/9ahlTdzgCfT1eZqfFsvoHmOaLzABjDZXZkN0QJ2Mp924s9c6cFHMMBXGvPpmDOmQ4/cpxFpuMcSs8A1C6Qo8GkTh7B9z9Cm3qEKENZGAQeMN/oqPvwLjb5BwWNsHI8GmBs5g9luXPYZ33RzmH4iR0JdMDhSfVYLDhkIPTDuNIH3hBKGFk/jqWzH8GgCGEFVYHrYJMz6PWMopwDAcgAb2hfTIh7PpBHInq1KAXCTVPYoaJOBCRqS1wDZx9vQVwkzmVhwU6mBjPu6A0B4q7CElEIXTiGgf7t18NdIB9yWTGgGOMAhydwB6JoFgLmw/B5fbZSMlPsGxH1VcvtwRb0jeJFYNjJOUamO1Wm6O/SFQOLhjFWxyjjl1j4Ez+jE533GONFTx90m1ZVs5Q/SCGBgez59JQjUtkkrF+tD8CBKSlkcd9RqcVmgISUqEVUGMjAKqH2fMQROdeuZBRhjcQoZm3R0AcZOHPbqC/C3g4IP4FIJ43hiJ2kgmrbs2L6yIraQ6UsvizcwCuaWdVJsx91s19CGViAPTywcW199QVx4/YwkY7S1pg6tjDiP+MYnhQcBp8qmg9w3l/9blixSlRevymgx0te7Ra/FRxN8MsvSBEQRnOl/fuGwvK8DkWvJo6zCUw9YKnW4MWZnJ1uL9lpNccJQeQ9goz94cg/Orf2ZmAgjQ1SLuAvKWm2nFPfpGk2uKvges6nrzFgUagpb5eHfIesvCglrZeTW9nTlr1q8rhBDS6Lfo33HAZDf9lROdAm71XNpbNGNPM6g4WQe1eB5EEEijHtUGyu4G2RpN14+5C79H/wBE0jctSqZJRYAAAAASUVORK5CYII=" width="64" height="64" alt=""><img class="h3d-attribution__logo" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANAAAAAiCAYAAAAu/ldmAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAbASURBVHgB7Z3hdZw4EIBn793/81UQUkHsCg5XELuCkAq8rgBcwcUVLKnAexUsriB2BatUEKcCnWYRXkzQjARCaPP43pOx0QgJodFII4FXsLAwE1LKRB3OdGh4Wq1WL3AirNRN7Ij4Ut3MV3BAXe9cHf4lRG7VNZ9a8g/wtgK7XLtWqMs1lSzKPcAwhA7PKlS25bSoo6FkqgzfO3lhPucwDAHH+8OGLWAEuq4/qXCly2R6RliP2EZKFR5t81XXx2tn4I7QeeLxWeVXWaeUNDk4otKkzDX/6cjnPsug5DPmepuOfCL9sZF1rzq2jobyrievnfTHTtaN1BmVbq3CD+nOXoXCMo9c+gHLuVEhtcmUIoQCnUm6YjHuzCH/PZN/0pH3qUANBYyro6FMrUANG2nRUbSe706OZ8/lKf0pUJsHKt8/YGb0sOcLIYLKcwMWqBvN1CEhRMqxwxBLcmnZa54omQo7yXRsOh6nCCmMJ7HJcwJwuPlNGizv7AqkuYd6/GlibVlxnMW8g3CgEq3h9yUBfu5YwPD5lylPq87UM9j2yj4likKBtBWiGjdrhSysTxHI+rTJpeVQ50RJTT2zvm+usVdQjz4yFbCzKYHuSJH1DFaoAZUobZ/4EyJBNe5Gw1ODCFbcPeHpoqyPUMHJm9jOV4Vt51wCdc+6BlppG8W/BTcK4BtSHz/BDfQcXnZP6gb6AeqGnTHXwPi+uqWeBz7DK5X3Y1+kyr+E2lvXB5YN59H/gTtZz7kE6meZAu25bdio8l28tkNmAjW5E8ExbW5Ix3nebog8OScC6XWS/MT1FyeIHFFHrkh6Ar+zSL+WPH3Oi2+EPFennGPpxpAuJ9JI4O81k3aewtd2GMsc6ID2v1eEiMl8k9ZHXfceJkJdG4eeFSGC5fU5DwiKuj8cYlWMWNpzznTPL9zaou7dt4TIJEM4HAWpwwVYDCObX6JSII3TXEhazH1gejgF/QCnDXd/XQuLf6eGcAnjeYKJ0PPka0YMLWSKv0QzB2pAK6QKV4H9XIizPkPnPi5wD3SuSa8vXpj4N/enn80jjIOy2s8wIbhTRtbLEAUh9lGFKkYLhHwm4l6tUCTWZ8EzuvGaFCjUWh7X8ab4g7NAaKoScGN0b4sVJGtPTGYQOVghoK3PUyDrg5y6heHghqBehlR6WETtZxMQaC1Pt0EB5g76cJ5ToDW0JkyBQdfvFfQ3zmYDaEKkD1luzknADYG6bNXDc02zVg99iGuXRHegXF1+B7drpuqw6Zzu7sruIlS4DLyWV4FZmdG4vItuDtSA42hVQPQAFQaRlEhemtYYJoJz97v20FxjMqXxSquhJ4SYaO+udyCxlGu2et3P8JqD4ASiVSANDtOw93NtHEHMvPY22TSwkMrswrns7E7XNK73BHgKmA5UnK8DFTQESdQKZGGF+vA9yUzk2+0bjXVoVuo55S4hXrDsGQxnai/nYQqh5yKVCnczbMciid0CIa5WyLf1KWA4AoZvIYodAX7WdGxIoFZ03MFxHZFF+hm9AmkrhA6FjYV4GVkPdTuwPALcCTk/EDBuQo8KkLb+bqw6DhvRcZQY0uH5nWoPl4GUKGHif0S1F4657p657n6Ay32qF+qQTxC4jgx57aRfcjnxbmjJ77/bG9LlVCJwRDJ1hzKxLqT28ZmJ30ZifYQKacA1qDE03wFoB86Siam9YXr/XUGIdOel3pF1Z5wSIgcLeEoKJJj4ucfFFdRztYuIvW5dcLH5fTsA/+pFAWHg9t99hGlJmfgKf5yCE2FutmBWTgF1j/04wxrFJFi8l4W9f653ofci6aH0i01d6bkvJZLAROjyc9MXbBeLAlmwPZHhmE9QOVIinnu5ET+ldWWIK8DCUyrnfZMXy58Q8a9re6c0hFsIhMV7Wb+8VtJBEHFrS+XImHgBnpG1QwlfMrxiRL80vywWKE7wQTrtL0M8O1HGWCHck2faP3f4Uo+sXdGiT0DWH2PxvT3KZNUa9znOqTjFQQS01vYWBYqTEgaADaT7ZdKhWLyX1VihO0NaAfR6zl5fHwOW+S84LphybnIBw76JsIfx3LY7jUWBFijGWCH05nGfvUph2DfjypmcNvhlp237xDIHWjBiORfKDWmxoRXgny3lAZyQoi/fRYEWOLjGanQK6AZXgD9QKbkFdd8IqBfGe+thUaAFEgsrhOREemx42OgFDAeHa/jC4HXAoRvmUwCzML4o0IINnBXKqK01uDirdzmgIlVgD8qiR+79lJ8mg+OWJrRw6KJGi/M3Kj+nsCtYWAiMPH75FN3HXY+bgOP/6Yl+d8f/lhDfXb4JCkEAAAAASUVORK5CYII=" width="208" height="34" alt="Hyper3D"></span></a>
        <div class="h3d-attribution__message" hidden aria-hidden="true"><span></span></div>
        </div>
      </div>
      <span class="h3d-attribution__live" role="status" aria-live="polite" aria-atomic="true"></span>
      <span class="h3d-attribution__live h3d-attribution__activity-live" role="status" aria-live="polite" aria-atomic="true"></span>
    `;
    shadow.append(style, root);
    mountAttributionSurface(host);
    const accountShell = root.querySelector('.h3d-attribution__account-shell');
    const brand = root.querySelector('.h3d-attribution__brand');
    brand.setAttribute('href', siteOrigin);
    updateAttributionSite = (origin) => {
      if (siteOrigin === origin) return;
      siteOrigin = origin;
      brand.setAttribute('href', siteOrigin);
      favicon.setAttribute('href', siteOrigin + '/favicon.ico');
      renderTaskNotice();
    };
    const accountSlot = root.querySelector('.h3d-attribution__account');
    const messageSlot = root.querySelector('.h3d-attribution__message');
    const live = root.querySelector('[role="status"]');
    const activity = root.querySelector('.h3d-attribution__activity');
    const activityLabel = root.querySelector('.h3d-attribution__activity-label');
    const activityLive = root.querySelector('.h3d-attribution__activity-live');
    const recoveryPanel = root.querySelector('.h3d-attribution__recovery');
    const recoveryText = root.querySelector('.h3d-attribution__recovery-text');
    const recoveryAction = root.querySelector('.h3d-attribution__recovery-action');
    const noticePanel = root.querySelector('.h3d-attribution__notice');
    const noticeLabel = root.querySelector('.h3d-attribution__notice-label');
    const noticeTitle = root.querySelector('.h3d-attribution__notice-title');
    const noticeBody = root.querySelector('.h3d-attribution__notice-body');
    const noticeTask = root.querySelector('.h3d-attribution__notice-task');
    const noticeFeedback = root.querySelector('.h3d-attribution__notice-feedback');
    const noticeActions = root.querySelector('.h3d-attribution__notice-actions');
    const dismissNotice = root.querySelector('.h3d-attribution__dismiss');
    const notices = [];
    const noticeCountdown = root.querySelector('.h3d-attribution__notice-countdown-progress');
    const NOTICE_DURATION_MS = 10000;
    let noticeTimer, clockNotice, noticeStarted = null;
    let noticeHovered = false;
    let recoveryPending = false;
    let recoveryFeedback = '';
    let recoveryKind = null;
    let format = new Intl.NumberFormat(uiLanguage, { maximumFractionDigits: 1 });
    let current = { account: null };
    let currentMessage = null;
    let timer;
    let compactTimer;
    let pointerInside = false;
    const settingsPanel = root.querySelector('#h3d-settings');
    const creditPanel = root.querySelector('#h3d-credit-confirmation');
    const creditConfirmationOption = root.querySelector('.h3d-credit-confirmation');
    const dontAskOption = root.querySelector('.h3d-dont-ask');
    const cancelCredit = root.querySelector('.h3d-credit-cancel');
    const languageSelect = root.querySelector('.h3d-language');
    Object.entries(uiLanguageNames).forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.lang = value;
      option.textContent = label;
      languageSelect.append(option);
    });
    languageSelect.addEventListener('change', () => {
      uiLanguagePreference = normalizeUiLanguage(languageSelect.value) || 'system';
      try { window.localStorage.setItem(UI_LANGUAGE_KEY, uiLanguagePreference); }
      catch { /* Keep this page's selection when storage is restricted. */ }
      renderLanguage();
    });
    window.addEventListener('languagechange', () => {
      if (uiLanguagePreference === 'system') renderLanguage();
    });
    window.addEventListener('storage', event => {
      if (event.key !== UI_LANGUAGE_KEY && event.key !== null) return;
      uiLanguagePreference = normalizeUiLanguage(event.newValue) || 'system';
      renderLanguage();
    });
    let displayedConfirmation = null;
    let returnFocus = null;
    const placement = mountAttributionDrag(host, root, restartCompactTimer);
    root.querySelector('.h3d-reset-position').addEventListener('click', () => placement.reset());

    function showPanel(panel) {
      const wasOpen = !settingsPanel.hidden || !creditPanel.hidden;
      const panelFocused = [settingsPanel, creditPanel].some(element => element.contains(shadow.activeElement));
      if (panel && !wasOpen) returnFocus = shadow.activeElement || document.activeElement;
      settingsPanel.hidden = panel !== settingsPanel;
      creditPanel.hidden = panel !== creditPanel;
      accountSlot.setAttribute('aria-expanded', String(panel === settingsPanel));
      root.toggleAttribute('data-panel-open', !!panel);
      syncNoticeClock();
      if (!panel && wasOpen && panelFocused && returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      restartCompactTimer();
      placement.layout();
    }

    renderCreditConfirmation = () => {
      const next = creditConfirmations[0] || null;
      if (next === displayedConfirmation) return;
      displayedConfirmation = next;
      dontAskOption.checked = false;
      creditPanel.removeAttribute('data-credit-attention');
      showPanel(next ? creditPanel : null);
      if (next) {
        // Restart the entrance emphasis when the next queued request is shown.
        void creditPanel.offsetWidth;
        creditPanel.setAttribute('data-credit-attention', '');
        cancelCredit.focus({ preventScroll: true });
      }
    };
    root.querySelector('.h3d-credit-ok').addEventListener('click', () => {
      if (!displayedConfirmation) return;
      if (dontAskOption.checked) setCreditConfirmationEnabled(false);
      displayedConfirmation.finish(true);
    });
    cancelCredit.addEventListener('click', () => { if (displayedConfirmation) displayedConfirmation.finish(false); });
    creditConfirmationOption.addEventListener('change', () => setCreditConfirmationEnabled(creditConfirmationOption.checked));
    root.querySelector('.h3d-settings-close').addEventListener('click', () => showPanel(null));
    accountSlot.addEventListener('click', () => {
      if (displayedConfirmation || !current.account) return;
      creditConfirmationOption.checked = creditConfirmationEnabled;
      const open = settingsPanel.hidden;
      showPanel(open ? settingsPanel : null);
      if (open) {
        returnFocus = accountSlot;
        languageSelect.focus({ preventScroll: true });
      }
    });
    document.addEventListener('pointerdown', event => {
      if (!settingsPanel.hidden && !event.composedPath().includes(host)) showPanel(null);
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || (settingsPanel.hidden && creditPanel.hidden)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (displayedConfirmation) displayedConfirmation.finish(false);
      else showPanel(null);
    }, true);

    function setCompact(compact) {
      root.toggleAttribute('data-compact', compact);
      accountShell.setAttribute('aria-hidden', String(compact));
      accountSlot.tabIndex = compact ? -1 : 0;
      // Attribution branding stays English regardless of the SDK UI language.
      brand.setAttribute('aria-label', (compact ? 'Hyper3D' : 'Made with Hyper3D') + ' — opens in a new tab');
    }

    function restartCompactTimer() {
      clearTimeout(compactTimer);
      setCompact(false);
      // Keep active progress, notices and keyboard/pointer interaction readable.
      if (pointerInside || shadow.activeElement || !settingsPanel.hidden || !creditPanel.hidden || !recoveryPanel.hidden || !noticePanel.hidden || root.hasAttribute('data-pointer-held') || root.hasAttribute('data-running') || root.hasAttribute('data-message')) return;
      compactTimer = setTimeout(() => setCompact(true), 5000);
    }

    // Capture also covers independently scrolling panels inside generated Apps.
    window.addEventListener('scroll', restartCompactTimer, { capture: true, passive: true });
    host.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      pointerInside = true;
      restartCompactTimer();
    });
    host.addEventListener('pointerleave', () => {
      pointerInside = false;
      restartCompactTimer();
    });
    host.addEventListener('focusin', restartCompactTimer);
    host.addEventListener('focusout', () => queueMicrotask(restartCompactTimer));
    restartCompactTimer();

    invocationListeners.add(items => {
      const wasRunning = root.hasAttribute('data-running');
      activity.hidden = items.length === 0;
      root.toggleAttribute('data-running', items.length > 0);
      if (wasRunning !== (items.length > 0)) restartCompactTimer();
      const item = items[0];
      const taskLabel = task => task.stage === 'Done' ? uiText('retrievingResult')
        : task.stage && !['Generating', 'Processing', 'generating', 'editing'].includes(task.stage) ? task.stage : uiText(task.labelKey);
      const label = items.length > 1 ? uiText('tasksRunning', { count: format.format(items.length) }) : item ? taskLabel(item) : '';
      activityLabel.textContent = label;
      activity.title = items.map(task => {
        const operation = uiText(task.labelKey);
        const status = taskLabel(task);
        return status === operation ? operation : `${operation} · ${status}`;
      }).join('\n');
      // Announce operation/count changes; backend percentages remain App-owned.
      if (activityLive.textContent !== label) activityLive.textContent = label;
    });
    publishInvocations();

    function icon() {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 14 14');
      svg.setAttribute('aria-hidden', 'true');
      // Inline the shared credits.svg wallet to keep this script self-contained.
      svg.innerHTML = '<path d="M10.0789 5.63167C9.95672 5.6344 9.84028 5.68712 9.75388 5.77881C9.66749 5.87049 9.6178 5.99407 9.61523 6.1237V7.85034C9.6178 7.97997 9.66749 8.10355 9.75388 8.19523C9.84028 8.28692 9.95672 8.33964 10.0789 8.34237H12.8593C12.9815 8.33964 13.0979 8.28692 13.1843 8.19523C13.2707 8.10355 13.3203 7.97997 13.3229 7.85034V6.11702C13.3203 5.98739 13.2707 5.86382 13.1843 5.77214C13.0979 5.68045 12.9815 5.62772 12.8593 5.625L10.0789 5.63167Z"/><path d="M12.8551 9.88296H10.0709C9.57109 9.88296 9.09173 9.67226 8.7383 9.29719C8.38486 8.92211 8.18631 8.41339 8.18631 7.88296V6.16163C8.18631 5.63119 8.38486 5.1225 8.7383 4.74742C9.09173 4.37235 9.57109 4.16163 10.0709 4.16163H12.8514C12.9517 4.15576 13.0523 4.16748 13.1491 4.1963V3.66297C13.1498 3.36283 13.0946 3.06552 12.9866 2.78809C12.8787 2.51067 12.7202 2.2586 12.5202 2.04637C12.3203 1.83414 12.0827 1.66593 11.8213 1.5514C11.5599 1.43686 11.2797 1.37827 10.9969 1.37897H2.22841C1.66215 1.37436 1.11733 1.60857 0.713743 2.03012C0.310154 2.45166 0.0808246 3.02605 0.0761778 3.62698V10.3376C0.075515 10.6378 0.130734 10.9351 0.238659 11.2125C0.346584 11.4899 0.505093 11.742 0.705078 11.9542C0.905063 12.1665 1.14259 12.3347 1.40401 12.4492C1.66543 12.5637 1.94559 12.6223 2.22841 12.6216H11.0007C11.5669 12.6262 12.1117 12.392 12.5153 11.9705C12.9189 11.5489 13.1483 10.9746 13.1529 10.3736V9.8403C13.0536 9.8483 12.9607 9.88296 12.8551 9.88296Z"/>';
      return svg;
    }

    function render() {
      root.dataset.state = current.account ? 'signed-in' : 'standard';
      host.dataset.state = root.dataset.state;
      accountShell.hidden = !current.account;
      accountSlot.hidden = !current.account;
      accountSlot.replaceChildren();
      if (!current.account) {
        if (!settingsPanel.hidden) showPanel(null);
        return;
      }
      const account = current.account;
      const avatar = document.createElement('span');
      avatar.className = 'h3d-attribution__avatar';
      avatar.setAttribute('aria-hidden', 'true');
      avatar.textContent = (account.name || 'U').slice(0, 1).toUpperCase();
      if (account.avatarUrl) {
        const image = document.createElement('img');
        // GetInfo URLs are data, never HTML; restrict the image URL schemes.
        try {
          const url = new URL(account.avatarUrl, document.baseURI);
          if (['https:', 'http:', 'blob:'].includes(url.protocol) || /^data:image\//i.test(account.avatarUrl)) image.src = url.href;
        } catch { /* Initial fallback remains visible. */ }
        image.referrerPolicy = 'no-referrer';
        image.alt = '';
        image.addEventListener('error', () => image.remove(), { once: true });
        avatar.append(image);
      }
      const balance = document.createElement('span');
      balance.className = 'h3d-attribution__balance';
      const amount = document.createElement('span');
      amount.textContent = Number.isFinite(account.credits) ? new Intl.NumberFormat(uiLanguage, { maximumFractionDigits: 1, ...(account.credits >= 1000000 ? { notation: 'compact' } : {}) }).format(Math.max(0, account.credits)) : '—';
      balance.append(icon(), amount);
      accountSlot.title = `${account.name || uiText('account')} · ${Number.isFinite(account.credits) ? uiText('creditAmount', { amount: amount.textContent }) : uiText('creditsUnavailable')}`;
      accountSlot.setAttribute('aria-label', `${uiText('accountSettings')} · ${accountSlot.title}`);
      accountSlot.append(avatar, balance);
      // The shell needs layout pixels; a viewport measurement includes page zoom.
      accountShell.style.setProperty('--account-width', `${accountSlot.offsetWidth}px`);
    }

    function clearNotice() {
      clearTimeout(timer);
      messageSlot.hidden = true;
      delete root.dataset.message;
      messageSlot.removeAttribute('title');
      currentMessage = null;
      live.textContent = '';
      restartCompactTimer();
    }

    // Latest message replaces the previous one and restarts its three-second timer.
    function showMessage(message) {
      const { text, tone = 'info' } = message;
      if (typeof text !== 'string' || !text.trim()) return;
      currentMessage = message;
      renderNotice();
      messageSlot.dataset.tone = ['info', 'success', 'error'].includes(tone) ? tone : 'info';
      messageSlot.hidden = false;
      root.dataset.message = '';
      restartCompactTimer();
      clearTimeout(timer);
      timer = setTimeout(clearNotice, 3000);
    }

    function renderNotice() {
      if (!currentMessage) return;
      const text = currentMessage.uiKey ? uiText(currentMessage.uiKey) : currentMessage.text;
      messageSlot.querySelector('span').textContent = text;
      messageSlot.title = text;
      live.textContent = currentMessage.uiKey ? text : currentMessage.announcement || text;
    }

    function noticeCopy(event) {
      switch (event.kind) {
        case 'balance': return [uiText('insufficientCredits'), ''];
        case 'subscription': return [uiText('subscriptionRequired'), uiText('chooseEligiblePlan')];
        case 'authorize': return [uiText('authorizationRequired'), uiText('reauthorizeToContinue')];
        case 'permission': return [uiText('accessDenied'), uiText('checkAccountPermissions')];
        case 'rate-limit': return [uiText('tooManyRequests'), uiText('tryAgainLater')];
        case 'interrupted': return [uiText(event.code === 'TIMEOUT' ? 'waitTimedOut' : 'stoppedWaiting'), uiText(event.task_uuid
          ? 'stoppingDoesNotCancel'
          : 'submissionStatusUnknown')];
        case 'canceled': return [uiText('taskCanceled'), ''];
        case 'selection': return [uiText('selectionRequired'), ''];
        case 'input': return [uiText('checkInput'), uiText('inputNoticeBody')];
        default: return [uiText('requestFailed'), uiText(event.task_uuid
          ? 'taskStatusBeforeRetry'
          : 'connectionAndInputs')];
      }
    }

    function renderTaskNotice() {
      const notice = notices[0];
      const focusedAction = noticeActions.contains(shadow.activeElement) ? shadow.activeElement.dataset.action : null;
      noticePanel.hidden = !notice;
      noticeActions.replaceChildren();
      if (!notice) { syncNoticeClock(); restartCompactTimer(); return; }
      const event = notice.event;
      const [title, body] = noticeCopy(event);
      noticeLabel.textContent = [event.label, notice.count > 1 ? uiText('noticeOccurrences', { count: notice.count }) : '', notices.length > 1 ? uiText('noticeQueue', { count: notices.length }) : ''].filter(Boolean).join(' · ');
      noticeTitle.textContent = title;
      noticeBody.textContent = body;
      noticeBody.hidden = !body;
      noticeTask.hidden = !event.task_uuid;
      noticeTask.textContent = event.task_uuid ? uiText('taskIdentity', { id: event.task_uuid }) : '';
      noticeFeedback.textContent = notice.feedback || '';
      function action(label, name, href) {
        const el = document.createElement(href ? 'a' : 'button');
        el.className = 'h3d-attribution__action';
        el.dataset.action = name;
        if (noticeActions.childElementCount) el.dataset.variant = 'secondary';
        el.textContent = notice.pending === name ? uiText('checking') : label;
        if (href) {
          el.href = href;
          el.target = '_blank';
          el.rel = 'noopener noreferrer';
          el.setAttribute('aria-label', uiText('brandLink', { brand: label }));
        } else {
          el.type = 'button';
          el.disabled = Boolean(notice.pending);
          el.addEventListener('click', () => runNoticeAction(notice, name));
        }
        noticeActions.append(el);
      }
      if (['balance', 'subscription'].includes(event.kind)) {
        action(uiText(event.kind === 'balance' ? 'topUp' : 'viewPlans'), 'hyper3d', siteOrigin + '/');
        action(uiText(event.kind === 'balance' ? 'refreshBalance' : 'refreshAccount'), 'account');
      }
      if (event.kind === 'authorize' || notice.needsAuth) action(uiText('reauthorize'), 'authorize');
      if (event.task_uuid && !['canceled', 'selection'].includes(event.kind)) action(uiText('checkTaskStatus'), 'status');
      const restoreAction = focusedAction || (!notice.pending && shadow.activeElement === dismissNotice ? notice.returnFocus : null);
      if (restoreAction) {
        const replacement = Array.from(noticeActions.children).find(el => el.dataset.action === restoreAction);
        if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
        else if (replacement) {
          notice.returnFocus = restoreAction;
          dismissNotice.focus({ preventScroll: true });
        }
      }
      if (!notice.pending) notice.returnFocus = null;
      syncNoticeClock();
      restartCompactTimer();
    }

    async function runNoticeAction(notice, action) {
      if (notice.pending || !notices.includes(notice)) return;
      notice.pending = action;
      notice.feedback = '';
      notice.controller = new AbortController();
      renderTaskNotice();
      const timeout = setTimeout(() => notice.controller.abort(), 15000);
      try {
        if (action === 'status') {
          const status = await publicApi.getTaskStatus(notice.event.task_uuid, { signal: notice.controller.signal });
          if (!notices.includes(notice)) return;
          notice.feedback = status.stage === 'Done' ? 'Task complete.'
            : ['Canceled', 'Cancelled'].includes(status.stage) ? 'Task canceled.'
            : status.stage === 'Failed' ? 'Task failed.'
            : status.stage === 'NeedSelection' ? 'Selection required.'
            : status.stage ? `Current stage: ${status.stage}`
            : 'Status unavailable. Try again later.';
          if (typeof status.stage === 'string' && status.stage) {
            emitNotification({ type: 'task-status', task_uuid: notice.event.task_uuid, stage: status.stage });
          }
        } else {
          if (action === 'authorize') await publicApi.authenticate();
          else await publicApi.getInfo();
          if (!notices.includes(notice)) return;
          const account = accountState.account;
          notice.needsAuth = false;
          notice.feedback = !account ? 'Sign in to refresh your account.' : action === 'authorize'
            ? 'Authorization checked.'
            : `Account refreshed${Number.isFinite(account.credits) ? ` · ${format.format(account.credits)} credits` : ''}`;
        }
      } catch (error) {
        if (!notices.includes(notice)) return;
        const failure = taskFailureNotice(error, { label: notice.event.label });
        const [failureTitle, failureBody] = noticeCopy(failure);
        notice.needsAuth = failure.kind === 'authorize';
        notice.feedback = error.code === 'AUTH_REDIRECTING' ? 'Opening authorization…'
          : error.name === 'AbortError' ? 'Status check timed out. Try again.'
          : ['authorize', 'permission', 'rate-limit', 'subscription', 'balance'].includes(failure.kind) ? failureBody || failureTitle
          : 'Unable to refresh. Try again.';
      } finally {
        clearTimeout(timeout);
        notice.pending = null;
        notice.remaining = NOTICE_DURATION_MS;
        if (notices.includes(notice)) renderTaskNotice();
      }
    }

    function addTaskNotice(event) {
      // Keep distinct task failures; aggregate repeated errors for the same task.
      const key = `${event.kind}:${event.code}:${event.task_uuid || ''}:${event.label}`;
      const existing = notices.find(item => item.key === key);
      if (existing) {
        existing.count++;
        existing.remaining = NOTICE_DURATION_MS;
        if (existing === clockNotice) noticeStarted = null;
      } else notices.push({ key, event, count: 1, remaining: NOTICE_DURATION_MS });
      renderTaskNotice();
    }

    function closeTaskNotice(manual) {
      const hadFocus = noticePanel.contains(shadow.activeElement);
      const notice = notices.shift();
      if (notice && notice.controller) notice.controller.abort();
      renderTaskNotice();
      if (manual && hadFocus && !notices.length) brand.focus({ preventScroll: true });
    }

    // Each queued notice receives ten visible, idle seconds. Timer updates do
    // not rebuild action buttons, announce every second, or steal focus.
    function syncNoticeClock() {
      clearTimeout(noticeTimer);
      const now = Date.now();
      if (clockNotice && noticeStarted !== null) clockNotice.remaining = Math.max(0, clockNotice.remaining - (now - noticeStarted));
      clockNotice = notices[0] || null;
      noticeStarted = null;
      if (!clockNotice) return;
      const paused = noticeHovered || noticePanel.contains(shadow.activeElement) || clockNotice.pending || document.hidden || root.hasAttribute('data-panel-open');
      if (!paused && clockNotice.remaining <= 0) { closeTaskNotice(false); return; }
      noticeCountdown.setAttribute('stroke-dashoffset', String(1 - clockNotice.remaining / NOTICE_DURATION_MS));
      if (!paused) {
        noticeStarted = now;
        noticeTimer = setTimeout(syncNoticeClock, Math.min(250, clockNotice.remaining));
      }
    }
    noticePanel.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') { noticeHovered = true; syncNoticeClock(); } });
    noticePanel.addEventListener('pointerleave', () => { noticeHovered = false; syncNoticeClock(); });
    noticePanel.addEventListener('focusin', syncNoticeClock);
    noticePanel.addEventListener('focusout', () => queueMicrotask(syncNoticeClock));
    document.addEventListener('visibilitychange', syncNoticeClock);
    dismissNotice.addEventListener('click', () => closeTaskNotice(true));

    function renderRecovery(state) {
      if (recoveryKind !== state.recovery) recoveryFeedback = '';
      recoveryKind = state.recovery;
      const hadFocus = shadow.activeElement === recoveryAction;
      recoveryPanel.hidden = !recoveryKind;
      recoveryText.textContent = recoveryKind ? recoveryFeedback || (recoveryKind === 'authorize'
        ? 'Your session has expired. Reauthorize to continue.'
        : recoveryKind === 'permission' ? 'Account access denied. Check your permissions, then retry.'
        : 'Unable to refresh account information. Please retry.') : '';
      recoveryAction.textContent = recoveryPending ? 'Connecting…' : recoveryKind === 'authorize' ? 'Reauthorize' : 'Retry';
      recoveryAction.disabled = recoveryPending;
      if (!recoveryKind && hadFocus) brand.focus({ preventScroll: true });
      restartCompactTimer();
    }

    recoveryAction.addEventListener('click', async () => {
      if (recoveryPending) return;
      const kind = recoveryKind;
      recoveryPending = true;
      recoveryFeedback = '';
      renderRecovery(accountState);
      try {
        if (kind === 'authorize') await publicApi.authenticate();
        else await publicApi.getInfo();
      } catch (error) {
        if (kind === recoveryKind && kind === 'authorize') {
          recoveryFeedback = error.code === 'AUTH_REDIRECTING' ? 'Opening authorization…'
            : error.code === 'AUTH_REQUIRED' ? 'Complete authorization, then try again.'
            : 'Authorization was not completed. Please try again.';
        }
      } finally {
        recoveryPending = false;
        renderRecovery(accountState);
      }
    });


    function renderLanguage() {
      uiLanguage = resolveUiLanguage();
      root.lang = uiLanguage;
      format = new Intl.NumberFormat(uiLanguage, { maximumFractionDigits: 1 });
      languageSelect.value = uiLanguagePreference;
      dismissNotice.setAttribute('aria-label', uiText('dismissNotification'));
      root.querySelector('.h3d-settings-close').setAttribute('aria-label', uiText('done'));
      root.querySelectorAll('[data-h3d-i18n]').forEach(element => { element.textContent = uiText(element.dataset.h3dI18n); });
      activity.setAttribute('aria-label', uiText('runningTasks'));
      setCompact(root.hasAttribute('data-compact'));
      render();
      renderNotice();
      renderTaskNotice();
      renderRecovery(accountState);
      publishInvocations();
      placement.layout();
    }

    render();
    renderRecovery(accountState);
    renderTaskNotice();
    subscribeAccount(state => {
      renderRecovery(state);
      const account = state.status === 'signed-in' ? state.account : null;
      let noticesChanged = false;
      for (let i = notices.length - 1; i >= 0; i--) {
        const owner = notices[i].event.accountId;
        if ((account && owner && owner !== account.id) || (state.status === 'signed-out' && !state.recovery)) {
          const removed = notices.splice(i, 1)[0];
          noticesChanged = true;
          if (removed.controller) removed.controller.abort();
        }
      }
      if (noticesChanged) renderTaskNotice();
      if (account === current.account) return;
      if (!account || !current.account || account.id !== current.account.id) clearNotice();
      current = { account };
      accountSlot.removeAttribute('title');
      accountSlot.removeAttribute('aria-label');
      render();
    });
    publicApi.subscribeNotifications(event => {
      if (event.type === 'task-error') {
        addTaskNotice(event);
      } else if (event.type === 'message') {
        showMessage(event);
      }
    });
    renderLanguage();
  }
  if (typeof document.createElement === 'function') {
    if (document.body) mountAttribution();
    else document.addEventListener('DOMContentLoaded', mountAttribution, { once: true });
  }
})();
