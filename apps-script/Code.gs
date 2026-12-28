/**
 * Abuse Mode — Personal Finance Tracker Backend
 * Unified Google Apps Script for:
 *   1) Mobile PWA Web App API (doPost Route B)
 *   2) Telegram Bot Quick-Entry Polling (pollTelegramUpdates trigger)
 *   3) Automated Weekly Gmail HTML Reporter (sendWeeklyReport)
 *
 * Required Script Properties (Project Settings -> Script Properties):
 *   - API_SECRET                : Shared secret for Web App API
 *   - TARGET_EMAIL              : Destination Gmail address for weekly reports
 *   - TELEGRAM_BOT_TOKEN        : Token from @BotFather
 *   - ALLOWED_TELEGRAM_CHAT_ID  : Owner's numeric Telegram chat_id (from @userinfobot)
 *   - SHEET_NAME                : (Optional) Sheet tab name, defaults to "Transactions"
 *
 * Auto-managed Script Properties:
 *   - LAST_TELEGRAM_UPDATE_ID   : Last processed Telegram update_id (managed by pollTelegramUpdates)
 *   - INITIAL_BALANCE           : Opening balance offset (numeric string, default '0')
 */

var TZ = 'Asia/Jakarta';
var DEFAULT_SHEET_NAME = 'Transactions';
var HEADERS = [
  'id',
  'date',
  'type',
  'amount',
  'category',
  'wallet',
  'note',
  'source',
  'created_at',
];

var VALID_EXPENSE_CATEGORIES = [
  'Makan',
  'Minum',
  'Transport',
  'Operasional',
  'Tagihan',
  'Belanja',
  'Lainnya',
];

var VALID_INCOME_CATEGORIES = ['Utama', 'Side Hustle', 'Lainnya'];
var VALID_WALLETS = ['Cash', 'Bank', 'E-Wallet / QRIS'];

// ============================================================================
// Configuration & Sheet Helpers
// ============================================================================

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  return {
    API_SECRET: (props.getProperty('API_SECRET') || '').trim(),
    TARGET_EMAIL: (props.getProperty('TARGET_EMAIL') || '').trim(),
    TELEGRAM_BOT_TOKEN: (props.getProperty('TELEGRAM_BOT_TOKEN') || '').trim(),
    ALLOWED_TELEGRAM_CHAT_ID: (props.getProperty('ALLOWED_TELEGRAM_CHAT_ID') || '').trim(),
    WEBAPP_URL: (props.getProperty('WEBAPP_URL') || '').trim(),
    SHEET_NAME: (props.getProperty('SHEET_NAME') || DEFAULT_SHEET_NAME).trim() || DEFAULT_SHEET_NAME,
    INITIAL_BALANCE: Math.round(Number(props.getProperty('INITIAL_BALANCE')) || 0),
  };
}

function getBalanceSummary_(rows) {
  var list = Array.isArray(rows) ? rows : readAllTransactions_();
  var props = PropertiesService.getScriptProperties();
  var initialBalance = Math.round(Number(props.getProperty('INITIAL_BALANCE')) || 0);
  var totalIncomeAllTime = 0;
  var totalExpenseAllTime = 0;

  for (var i = 0; i < list.length; i++) {
    var amt = Number(list[i].amount) || 0;
    if (list[i].type === 'income') {
      totalIncomeAllTime += amt;
    } else {
      totalExpenseAllTime += amt;
    }
  }

  return {
    initialBalance: initialBalance,
    totalIncomeAllTime: Math.round(totalIncomeAllTime),
    totalExpenseAllTime: Math.round(totalExpenseAllTime),
    currentBalance: Math.round(initialBalance + totalIncomeAllTime - totalExpenseAllTime),
  };
}

function setBalanceToTarget_(targetAmount, skipLock) {
  return withScriptLock_(skipLock, function () {
    var target = Math.round(Number(targetAmount));
    if (!isFinite(target) || target < 0) {
      throw new Error('Nominal saldo tidak valid (minimal 0).');
    }

    var rows = readAllTransactions_();
    var previous = getBalanceSummary_(rows);
    var netAllTime = previous.totalIncomeAllTime - previous.totalExpenseAllTime;
    var newInitial = target - netAllTime;

    PropertiesService.getScriptProperties().setProperty(
      'INITIAL_BALANCE',
      String(newInitial)
    );

    return {
      previous: previous,
      balance: {
        initialBalance: newInitial,
        totalIncomeAllTime: previous.totalIncomeAllTime,
        totalExpenseAllTime: previous.totalExpenseAllTime,
        currentBalance: target,
      },
    };
  });
}

function getOrCreateSheet_() {
  var config = getConfig_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(config.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(config.SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.getRange('B:B').setNumberFormat('@');
  } else {
    var firstRow = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
    var missingHeaders = String(firstRow[0] || '').trim() !== 'id';
    if (missingHeaders) {
      sheet.insertRowBefore(1);
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }

  return sheet;
}

function readAllTransactions_() {
  var sheet = getOrCreateSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  var rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  var list = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r[0] || '').trim();
    if (!id) continue;

    var dateVal = r[1];
    var dateStr = '';
    if (dateVal instanceof Date) {
      dateStr = Utilities.formatDate(dateVal, TZ, 'yyyy-MM-dd');
    } else {
      dateStr = String(dateVal || '').trim().slice(0, 10);
    }

    var typeStr = String(r[2] || '').trim().toLowerCase() === 'income' ? 'income' : 'expense';
    var amountNum = Math.round(Number(r[3]) || 0);
    var categoryStr = String(r[4] || 'Lainnya').trim() || 'Lainnya';
    var walletStr = String(r[5] || 'E-Wallet / QRIS').trim() || 'E-Wallet / QRIS';
    var noteStr = String(r[6] || '').trim();
    var sourceStr = String(r[7] || 'web').trim().toLowerCase() === 'telegram' ? 'telegram' : 'web';
    var createdAtVal = r[8];
    var createdAtStr =
      createdAtVal instanceof Date
        ? createdAtVal.toISOString()
        : String(createdAtVal || '').trim();

    list.push({
      id: id,
      date: dateStr,
      type: typeStr,
      amount: amountNum,
      category: categoryStr,
      wallet: walletStr,
      note: noteStr,
      source: sourceStr,
      created_at: createdAtStr,
      _row: i + 2,
    });
  }

  return list;
}

function withScriptLock_(skipLock, fn) {
  if (skipLock) return fn();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function findTransactionRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  var target = String(id).trim();
  if (!target) return -1;

  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() === target) {
      return i + 2;
    }
  }
  return -1;
}

function appendTransactionWithStatus_(tx, skipLock) {
  return withScriptLock_(skipLock, function () {
    var sheet = getOrCreateSheet_();
    var clean = {
      id: String(tx.id || generateId_(tx.source === 'telegram' ? 'tg' : 'web')).trim(),
      date: sanitizeDate_(tx.date),
      type: tx.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.round(Number(tx.amount) || 0)),
      category: sanitizeCategory_(tx.category, tx.type === 'income' ? 'income' : 'expense'),
      wallet: sanitizeWallet_(tx.wallet),
      note: String(tx.note || '').trim().slice(0, 200),
      source: tx.source === 'telegram' ? 'telegram' : 'web',
      created_at: tx.created_at ? String(tx.created_at) : new Date().toISOString(),
    };

    // Idempotency guard: skip appending if ID already exists in column A
    if (findTransactionRowById_(sheet, clean.id) !== -1) {
      return { transaction: clean, inserted: false };
    }

    var nextRow = sheet.getLastRow() + 1;
    var rowValues = [
      clean.id,
      clean.date,
      clean.type,
      clean.amount,
      clean.category,
      clean.wallet,
      clean.note,
      clean.source,
      clean.created_at,
    ];
    sheet.getRange(nextRow, 2).setNumberFormat('@');
    sheet.getRange(nextRow, 1, 1, HEADERS.length).setValues([rowValues]);
    SpreadsheetApp.flush();
    return { transaction: clean, inserted: true };
  });
}

function appendTransaction_(tx, skipLock) {
  return appendTransactionWithStatus_(tx, skipLock).transaction;
}

function deleteTransactionById_(id) {
  return withScriptLock_(false, function () {
    var sheet = getOrCreateSheet_();
    var rowIndex = findTransactionRowById_(sheet, id);
    if (rowIndex === -1) return false;

    sheet.deleteRow(rowIndex);
    SpreadsheetApp.flush();
    return true;
  });
}

function deleteLatestTelegramTransaction_(skipLock) {
  return withScriptLock_(skipLock, function () {
    var list = readAllTransactions_();
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i].source === 'telegram') {
        var sheet = getOrCreateSheet_();
        sheet.deleteRow(list[i]._row);
        SpreadsheetApp.flush();
        return list[i];
      }
    }
    return null;
  });
}

// ============================================================================
// HTTP Entry Points: doGet & doPost (Route B: Web App API only)
// ============================================================================

function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'Abuse Mode Personal Finance API',
    timezone: TZ,
  });
}

function doPost(e) {
  var payload;
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!raw) {
      return jsonResponse_({ ok: false, error: 'Empty request body' });
    }
    payload = JSON.parse(raw);
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON payload' });
  }

  // Route B: Web App API (Telegram ingestion uses pollTelegramUpdates() trigger)
  if (payload && typeof payload.secret !== 'undefined') {
    try {
      return handleWebAppRequest_(payload);
    } catch (apiErr) {
      return jsonResponse_({
        ok: false,
        error: apiErr && apiErr.message ? apiErr.message : String(apiErr),
      });
    }
  }

  return jsonResponse_({ ok: false, error: 'Unsupported request route' });
}

// ============================================================================
// Route B — Web App API
// ============================================================================

function handleWebAppRequest_(payload) {
  var config = getConfig_();
  if (!config.API_SECRET) {
    return jsonResponse_({
      ok: false,
      error: 'API_SECRET belum diatur di Script Properties.',
    });
  }

  if (String(payload.secret) !== config.API_SECRET) {
    return jsonResponse_({ ok: false, error: 'Unauthorized: API secret salah.' });
  }

  var action = String(payload.action || '').trim().toLowerCase();

  if (action === 'list') {
    var rawRows = readAllTransactions_();
    var balance = getBalanceSummary_(rawRows);
    var items = rawRows.map(stripInternalRow_);
    items.sort(compareTxDesc_);
    return jsonResponse_({ ok: true, transactions: items, balance: balance });
  }

  if (action === 'add') {
    var tx = payload.transaction || {};
    var amount = Math.round(Number(tx.amount) || 0);
    if (amount <= 0) {
      return jsonResponse_({ ok: false, error: 'Nominal harus lebih dari 0.' });
    }
    var saved = appendTransaction_({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      amount: amount,
      category: tx.category,
      wallet: tx.wallet,
      note: tx.note,
      source: 'web',
      created_at: tx.created_at,
    });
    return jsonResponse_({ ok: true, transaction: saved, balance: getBalanceSummary_() });
  }

  if (action === 'delete') {
    var id = String(payload.id || '').trim();
    if (!id) {
      return jsonResponse_({ ok: false, error: 'ID transaksi wajib diisi.' });
    }
    var deleted = deleteTransactionById_(id);
    return jsonResponse_({
      ok: true,
      deleted: deleted,
      deletedId: id,
      balance: getBalanceSummary_(),
    });
  }

  if (action === 'set_balance') {
    if (
      typeof payload.amount === 'undefined' ||
      payload.amount === null ||
      String(payload.amount).trim() === ''
    ) {
      return jsonResponse_({ ok: false, error: 'Nominal saldo wajib diisi.' });
    }
    var targetVal = Number(payload.amount);
    if (!isFinite(targetVal) || targetVal < 0) {
      return jsonResponse_({ ok: false, error: 'Nominal saldo harus angka >= 0.' });
    }
    var updated = setBalanceToTarget_(targetVal, false);
    return jsonResponse_({
      ok: true,
      balance: updated.balance,
      previousBalance: updated.previous.currentBalance,
    });
  }

  if (action === 'send_test_report') {
    var info = sendWeeklyReport();
    return jsonResponse_({
      ok: true,
      sentTo: info.to,
      message: 'Weekly report terkirim ke ' + info.to,
    });
  }

  return jsonResponse_({ ok: false, error: 'Action tidak dikenal: ' + action });
}

// ============================================================================
// Telegram Bot Polling & Natural Quick-Entry Parser
// ============================================================================

/**
 * Polls Telegram Bot updates safely via getUpdates (no webhook 302 retry storm).
 * Intended to run every 1 minute via trigger created by setupPollingTrigger().
 */
function pollTelegramUpdates() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return;
  }

  try {
    var config = getConfig_();
    if (!config.TELEGRAM_BOT_TOKEN) {
      Logger.log('pollTelegramUpdates skipped: TELEGRAM_BOT_TOKEN belum diatur.');
      return;
    }

    var props = PropertiesService.getScriptProperties();
    var lastIdRaw = props.getProperty('LAST_TELEGRAM_UPDATE_ID');
    var reqPayload = {
      timeout: 0,
      allowed_updates: ['message'],
    };

    var lastIdTrimmed = lastIdRaw !== null ? String(lastIdRaw).trim() : '';
    if (lastIdTrimmed !== '') {
      var parsedLastId = Number(lastIdTrimmed);
      if (isFinite(parsedLastId) && parsedLastId >= 0) {
        reqPayload.offset = Math.floor(parsedLastId) + 1;
      }
    }

    var url = 'https://api.telegram.org/bot' + config.TELEGRAM_BOT_TOKEN + '/getUpdates';
    var response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(reqPayload),
      muteHttpExceptions: true,
    });

    var code = response.getResponseCode();
    var rawBody = response.getContentText();
    if (code !== 200) {
      Logger.log('getUpdates HTTP ' + code + ': ' + rawBody);
      return;
    }

    var data;
    try {
      data = JSON.parse(rawBody);
    } catch (parseErr) {
      Logger.log('getUpdates invalid JSON: ' + parseErr);
      return;
    }

    if (!data || !data.ok || !Array.isArray(data.result)) {
      Logger.log('getUpdates error payload: ' + rawBody);
      return;
    }

    var updates = data.result.slice().sort(function (a, b) {
      return Number(a && a.update_id) - Number(b && b.update_id);
    });

    for (var i = 0; i < updates.length; i++) {
      var update = updates[i];
      if (!update) continue;

      try {
        handleTelegramUpdate_(update, true);
      } catch (updErr) {
        Logger.log(
          'Telegram update error (update_id=' + String(update.update_id) + '): ' + updErr
        );
        // Stop before advancing offset so a transient Sheets failure retries next poll.
        // Deterministic IDs ('tg_' + update_id) guard against duplicate rows.
        break;
      }

      if (typeof update.update_id === 'number' && isFinite(update.update_id)) {
        props.setProperty('LAST_TELEGRAM_UPDATE_ID', String(Math.floor(update.update_id)));
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function handleTelegramUpdate_(payload, skipLock) {
  var config = getConfig_();
  var message = payload && payload.message;
  if (!message || !message.chat) return;

  var chatId = String(message.chat.id);
  // Strict owner whitelist: mismatch is silently ignored
  if (!config.ALLOWED_TELEGRAM_CHAT_ID || chatId !== config.ALLOWED_TELEGRAM_CHAT_ID) {
    return;
  }

  var text = String(message.text || '').trim();
  if (!text) return;

  var tokens = text.split(/\s+/);
  var lowerFirst = tokens[0].toLowerCase().replace(/@[a-z0-9_]+$/i, '');

  if (lowerFirst === '/help' || lowerFirst === '/start') {
    sendTelegramMessage_(chatId, buildTelegramHelpText_());
    return;
  }

  if (lowerFirst === '/setbalance' || lowerFirst === '/setsaldo') {
    var argTokens = tokens.slice(1);
    var rawAmtToken = '';
    if (argTokens.length === 1) {
      rawAmtToken = argTokens[0];
    } else if (argTokens.length === 2 && /^rp\.?$/i.test(argTokens[0])) {
      rawAmtToken = argTokens[1];
    }

    var isNegative = /^-|^(?:rp\.?)\s*-/i.test(rawAmtToken);
    var parsedTarget =
      rawAmtToken && !isNegative
        ? parseIndonesianAmountToken_(rawAmtToken, true)
        : null;

    if (!parsedTarget || argTokens.length === 0 || (argTokens.length > 2) || (argTokens.length === 2 && !/^rp\.?$/i.test(argTokens[0]))) {
      sendTelegramMessage_(
        chatId,
        'Format: /setbalance <nominal>\nContoh: /setbalance 170k, /setbalance 1,5jt, atau /setbalance 0'
      );
      return;
    }

    var balUpdate = setBalanceToTarget_(parsedTarget.amount, skipLock);
    sendTelegramMessage_(
      chatId,
      [
        'Saldo diperbarui.',
        'Saldo sebelumnya   : ' + formatBalanceIDR_(balUpdate.previous.currentBalance),
        'Total Saldo        : ' + formatBalanceIDR_(balUpdate.balance.currentBalance),
        'Saldo Awal (offset): ' + formatBalanceIDR_(balUpdate.balance.initialBalance),
      ].join('\n')
    );
    return;
  }

  if (lowerFirst === '/saldo' || lowerFirst === '/balance') {
    var current = getBalanceSummary_(readAllTransactions_());
    sendTelegramMessage_(
      chatId,
      [
        'Total Saldo         : ' + formatBalanceIDR_(current.currentBalance),
        'Saldo Awal (offset) : ' + formatBalanceIDR_(current.initialBalance),
        'Total Masuk (all)   : +' + formatIDR_(current.totalIncomeAllTime),
        'Total Keluar (all)  : -' + formatIDR_(current.totalExpenseAllTime),
      ].join('\n')
    );
    return;
  }

  if (lowerFirst === '/hari') {
    sendTelegramMessage_(chatId, buildTodaySummaryText_());
    return;
  }

  if (lowerFirst === '/minggu') {
    sendTelegramMessage_(chatId, buildWeekSummaryText_());
    return;
  }

  if (lowerFirst === '/undo') {
    var removed = deleteLatestTelegramTransaction_(skipLock);
    if (!removed) {
      sendTelegramMessage_(chatId, 'Tidak ada transaksi Telegram untuk dibatalkan.');
      return;
    }
    var afterBal = getBalanceSummary_(readAllTransactions_());
    var sign = removed.type === 'income' ? '+' : '-';
    var noteSuffix = removed.note ? ' "' + removed.note + '"' : '';
    sendTelegramMessage_(
      chatId,
      'Dibatalkan: ' +
        sign +
        formatIDR_(removed.amount) +
        ' [' +
        removed.category +
        ' | ' +
        removed.wallet +
        ']' +
        noteSuffix +
        '\nSaldo sekarang: ' +
        formatBalanceIDR_(afterBal.currentBalance)
    );
    return;
  }

  if (lowerFirst === '/report') {
    try {
      var res = sendWeeklyReport();
      sendTelegramMessage_(
        chatId,
        'Weekly report berhasil dikirim ke Gmail (' + res.to + ').'
      );
    } catch (err) {
      sendTelegramMessage_(
        chatId,
        'Gagal mengirim report: ' + (err && err.message ? err.message : String(err))
      );
    }
    return;
  }

  // Parse natural quick-input transaction
  var parsed = parseTelegramTransaction_(text);
  if (!parsed) {
    sendTelegramMessage_(
      chatId,
      'Format belum terbaca.\nContoh:\n• 25k makan soto\n• 15000 kopi qris\n• +500k side hustle dp klien bank\nKetik /help untuk panduan.'
    );
    return;
  }

  var hasUpdateId = typeof payload.update_id === 'number' && isFinite(payload.update_id);
  var txId = hasUpdateId
    ? 'tg_' + String(Math.floor(payload.update_id))
    : generateId_('tg');

  var saveResult = appendTransactionWithStatus_(
    {
      id: txId,
      date: getTodayJakarta_(),
      type: parsed.type,
      amount: parsed.amount,
      category: parsed.category,
      wallet: parsed.wallet,
      note: parsed.note,
      source: 'telegram',
      created_at: new Date().toISOString(),
    },
    skipLock
  );

  // Skip duplicate confirmation if row ID already existed in column A
  if (!saveResult.inserted) {
    Logger.log('Skipped duplicate Telegram transaction: ' + txId);
    return;
  }

  var saved = saveResult.transaction;
  var allRows = readAllTransactions_();
  var weekTotal = getRolling7DaysTotal_(saved.type, allRows);
  var balance = getBalanceSummary_(allRows);
  var prefixSign = saved.type === 'income' ? '+' : '-';
  var metricLabel =
    saved.type === 'income'
      ? 'Total masuk minggu ini'
      : 'Total keluar minggu ini';
  var quotedNote = saved.note ? ' "' + saved.note + '"' : '';

  var reply =
    'Tercatat: ' +
    prefixSign +
    formatIDR_(saved.amount) +
    ' [' +
    saved.category +
    ' | ' +
    saved.wallet +
    ']' +
    quotedNote +
    ' | ' +
    metricLabel +
    ': ' +
    formatIDR_(weekTotal) +
    ' (ketik /undo jika salah) | Saldo: ' +
    formatBalanceIDR_(balance.currentBalance);

  sendTelegramMessage_(chatId, reply);
}

/**
 * Parses Indonesian shorthand finance text:
 *   "25k makan soto"
 *   "15000 kopi qris"
 *   "1.5jt tagihan listrik bank"
 *   "+500k side hustle dp klien bank"
 *   "+2jt utama"
 */
function parseTelegramTransaction_(rawText) {
  var trimmed = String(rawText || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;

  var tokens = trimmed.split(' ');
  var amountToken = tokens[0];
  var parsedAmount = parseIndonesianAmountToken_(amountToken);
  if (!parsedAmount || parsedAmount.amount <= 0) {
    return null;
  }

  var type = parsedAmount.type;
  var restTokens = tokens.slice(1);

  // 1) Detect wallet keyword anywhere and remove wallet token from note
  var wallet = 'E-Wallet / QRIS';
  var remainingAfterWallet = [];
  var walletMatched = false;

  for (var i = 0; i < restTokens.length; i++) {
    var tok = restTokens[i];
    var cleanTok = tok.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9-]+$/g, '');
    var detectedWallet = matchWalletKeyword_(cleanTok);
    if (!walletMatched && detectedWallet) {
      wallet = detectedWallet;
      walletMatched = true;
    } else {
      remainingAfterWallet.push(tok);
    }
  }

  // 2) Detect category from keywords & clean redundant category-header tokens from note
  var catResult = detectCategoryAndCleanNote_(remainingAfterWallet, type);

  return {
    type: type,
    amount: parsedAmount.amount,
    category: catResult.category,
    wallet: wallet,
    note: catResult.note,
  };
}

function parseIndonesianAmountToken_(token, allowZero) {
  var str = String(token || '').trim();
  if (!str) return null;

  var type = 'expense';
  if (str.charAt(0) === '+') {
    type = 'income';
    str = str.slice(1);
  } else if (str.charAt(0) === '-') {
    str = str.slice(1);
  }

  str = str.replace(/^rp\.?/i, '').trim().toLowerCase();
  var match = str.match(/^(\d[\d.,]*)(k|rb|ribu|jt|juta|m)?$/i);
  if (!match) return null;

  var numPart = match[1];
  var unit = (match[2] || '').toLowerCase();

  var multiplier = 1;
  if (unit === 'k' || unit === 'rb' || unit === 'ribu') {
    multiplier = 1000;
  } else if (unit === 'jt' || unit === 'juta' || unit === 'm') {
    multiplier = 1000000;
  }

  var numericVal = 0;
  if (multiplier > 1) {
    // Allow decimal shorthand like 1.5jt, 1,5jt, 2.25jt, 12,5k
    if (/^\d+[.,]\d{1,2}$/.test(numPart)) {
      numericVal = parseFloat(numPart.replace(',', '.'));
    } else {
      numericVal = parseInt(numPart.replace(/[.,]/g, ''), 10);
    }
  } else {
    // No unit suffix: treat dots/commas as thousand separators (25.000 -> 25000)
    numericVal = parseInt(numPart.replace(/[.,]/g, ''), 10);
  }

  var invalid = allowZero
    ? !isFinite(numericVal) || numericVal < 0
    : !isFinite(numericVal) || numericVal <= 0;
  if (invalid) return null;

  return {
    type: type,
    amount: Math.round(numericVal * multiplier),
  };
}

function matchWalletKeyword_(cleanTok) {
  if (!cleanTok) return null;
  var ewalletKeys = [
    'qris',
    'dana',
    'gopay',
    'ovo',
    'ewallet',
    'e-wallet',
    'shopeepay',
    'spay',
    'linkaja',
  ];
  if (ewalletKeys.indexOf(cleanTok) !== -1) return 'E-Wallet / QRIS';

  var bankKeys = [
    'bank',
    'bri',
    'bca',
    'mandiri',
    'jago',
    'bni',
    'bsi',
    'seabank',
    'blu',
    'tf',
    'transfer',
  ];
  if (bankKeys.indexOf(cleanTok) !== -1) return 'Bank';

  var cashKeys = ['cash', 'tunai'];
  if (cashKeys.indexOf(cleanTok) !== -1) return 'Cash';

  return null;
}

function detectCategoryAndCleanNote_(tokens, type) {
  var joinedLower = tokens.join(' ').toLowerCase();
  var category = 'Lainnya';
  var stripIndices = {};

  if (type === 'income') {
    // Check explicit multi-word "side hustle"
    for (var i = 0; i < tokens.length - 1; i++) {
      if (
        cleanWord_(tokens[i]) === 'side' &&
        cleanWord_(tokens[i + 1]) === 'hustle'
      ) {
        category = 'Side Hustle';
        stripIndices[i] = true;
        stripIndices[i + 1] = true;
        break;
      }
    }

    if (category === 'Lainnya') {
      var sideKeywords = [
        'side',
        'hustle',
        'klien',
        'client',
        'project',
        'proyek',
        'freelance',
        'dp',
        'jasa',
        'komisi',
        'bonus',
        'iklan',
        'operasional',
        'modal',
      ];
      var utamaKeywords = ['utama', 'gaji', 'salary', 'pokok', 'bulanan'];

      for (var j = 0; j < tokens.length; j++) {
        var w = cleanWord_(tokens[j]);
        if (sideKeywords.indexOf(w) !== -1) {
          category = 'Side Hustle';
          if (w === 'side' || w === 'hustle') stripIndices[j] = true;
          break;
        }
        if (utamaKeywords.indexOf(w) !== -1) {
          category = 'Utama';
          if (w === 'utama') stripIndices[j] = true;
          break;
        }
      }
    }
  } else {
    var rules = [
      {
        category: 'Minum',
        stripLabels: ['minum'],
        pattern:
          /\b(kopi|coffee|americano|espresso|cappuccino|latte|es|teh|boba|matcha|jus|juice|air|mineral|minum|minuman|susu|coklat)\b/i,
      },
      {
        category: 'Makan',
        stripLabels: ['makan'],
        pattern:
          /\b(makan|makanan|nasi|padang|soto|mie|bakso|baso|ayam|sate|warteg|roti|jajan|snack|gorengan|sarapan|siang|malam|lauk)\b/i,
      },
      {
        category: 'Transport',
        stripLabels: ['transport'],
        pattern:
          /\b(transport|bensin|bbm|pertalite|pertamax|parkir|ojek|ojol|gojek|grab|maxim|tol|servis|service|kereta|krl|mrt|bus|taksi|taxi)\b/i,
      },
      {
        category: 'Tagihan',
        stripLabels: ['tagihan'],
        pattern:
          /\b(tagihan|listrik|pln|wifi|internet|kuota|pulsa|pajak|air|pdam|bpjs|cicilan|kos|kost|sewa|langganan|spotify|netflix)\b/i,
      },
      {
        category: 'Belanja',
        stripLabels: ['belanja'],
        pattern:
          /\b(belanja|sabun|baju|skincare|shampoo|celana|sepatu|tokped|shopee|indomaret|alfamart|supermarket|laundry)\b/i,
      },
      {
        category: 'Operasional',
        stripLabels: ['operasional'],
        pattern:
          /\b(operasional|klien|client|project|proyek|iklan|ads|modal|domain|hosting|server|software|tools|alat|print)\b/i,
      },
    ];

    for (var r = 0; r < rules.length; r++) {
      var rule = rules[r];
      if (rule.pattern.test(joinedLower)) {
        category = rule.category;
        if (tokens.length > 1) {
          for (var t = 0; t < tokens.length; t++) {
            if (rule.stripLabels.indexOf(cleanWord_(tokens[t])) !== -1) {
              stripIndices[t] = true;
              break;
            }
          }
        }
        break;
      }
    }

    if (category === 'Lainnya' && joinedLower === 'lainnya') {
      stripIndices[0] = true;
    }
  }

  var noteParts = [];
  for (var n = 0; n < tokens.length; n++) {
    if (!stripIndices[n]) noteParts.push(tokens[n]);
  }

  return {
    category: category,
    note: noteParts.join(' ').trim(),
  };
}

function cleanWord_(tok) {
  return String(tok || '')
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
}

function getRolling7DaysTotal_(type, rows) {
  var today = getTodayJakarta_();
  var startDate = shiftDate_(today, -6);
  var list = Array.isArray(rows) ? rows : readAllTransactions_();
  var total = 0;
  for (var i = 0; i < list.length; i++) {
    var tx = list[i];
    if (tx.date >= startDate && tx.date <= today && tx.type === type) {
      total += tx.amount;
    }
  }
  return total;
}

function buildTodaySummaryText_() {
  var today = getTodayJakarta_();
  var list = readAllTransactions_();
  var income = 0;
  var expense = 0;
  var count = 0;

  for (var i = 0; i < list.length; i++) {
    var tx = list[i];
    if (tx.date !== today) continue;
    count++;
    if (tx.type === 'income') income += tx.amount;
    else expense += tx.amount;
  }

  var net = income - expense;
  var balance = getBalanceSummary_(list);
  return [
    'Ringkasan Hari Ini (' + today + ')',
    'Masuk : +' + formatIDR_(income),
    'Keluar: -' + formatIDR_(expense),
    'Net   : ' + formatSignedIDR_(net),
    'Jumlah: ' + count + ' transaksi',
    'Saldo: ' + formatBalanceIDR_(balance.currentBalance),
  ].join('\n');
}

function buildWeekSummaryText_() {
  var today = getTodayJakarta_();
  var startDate = shiftDate_(today, -6);
  var list = readAllTransactions_();
  var income = 0;
  var expense = 0;
  var count = 0;
  var catTotals = {};

  for (var i = 0; i < list.length; i++) {
    var tx = list[i];
    if (tx.date < startDate || tx.date > today) continue;
    count++;
    if (tx.type === 'income') {
      income += tx.amount;
    } else {
      expense += tx.amount;
      catTotals[tx.category] = (catTotals[tx.category] || 0) + tx.amount;
    }
  }

  var topCats = Object.keys(catTotals)
    .map(function (k) {
      return { name: k, total: catTotals[k] };
    })
    .sort(function (a, b) {
      return b.total - a.total;
    })
    .slice(0, 3);

  var balance = getBalanceSummary_(list);
  var lines = [
    'Ringkasan 7 Hari (' + startDate + ' s/d ' + today + ')',
    'Masuk : +' + formatIDR_(income),
    'Keluar: -' + formatIDR_(expense),
    'Net   : ' + formatSignedIDR_(income - expense),
    'Item  : ' + count + ' transaksi',
  ];

  if (topCats.length > 0) {
    lines.push('');
    lines.push('Top 3 Pengeluaran:');
    for (var c = 0; c < topCats.length; c++) {
      var pct = expense > 0 ? Math.round((topCats[c].total / expense) * 100) : 0;
      lines.push(
        c + 1 + '. ' + topCats[c].name + ': ' + formatIDR_(topCats[c].total) + ' (' + pct + '%)'
      );
    }
  }

  lines.push('Saldo: ' + formatBalanceIDR_(balance.currentBalance));
  return lines.join('\n');
}

function buildTelegramHelpText_() {
  return [
    'Abuse Mode — Quick Finance Bot',
    '',
    'Catat Pengeluaran:',
    '• 25k makan soto',
    '• 15000 kopi qris',
    '• 1.5jt tagihan listrik bank',
    '• 30rb bensin cash',
    '',
    'Kategori keluar: Makan, Minum, Transport, Operasional, Tagihan, Belanja, Lainnya',
    '',
    'Catat Pemasukan (awalan +):',
    '• +500k side hustle dp klien bank',
    '• +2jt utama',
    '',
    'Perintah:',
    '/saldo            — Cek total saldo & offset (/balance)',
    '/setbalance 170k  — Atur total saldo saat ini (/setsaldo)',
    '/hari             — Ringkasan hari ini',
    '/minggu           — Ringkasan 7 hari + top 3 kategori',
    '/undo             — Hapus transaksi Telegram terakhir',
    '/report           — Kirim Weekly HTML Report ke Gmail',
    '/help             — Panduan ini',
  ].join('\n');
}

function sendTelegramMessage_(chatId, text) {
  var config = getConfig_();
  if (!config.TELEGRAM_BOT_TOKEN) return;

  var url =
    'https://api.telegram.org/bot' + config.TELEGRAM_BOT_TOKEN + '/sendMessage';

  UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text: text,
      disable_web_page_preview: true,
    }),
    muteHttpExceptions: true,
  });
}

// ============================================================================
// Automated Weekly Gmail HTML Reporter
// ============================================================================

function sendWeeklyReport() {
  var config = getConfig_();
  if (!config.TARGET_EMAIL) {
    throw new Error('TARGET_EMAIL belum diatur di Script Properties.');
  }

  var today = getTodayJakarta_();
  var currStart = shiftDate_(today, -6);
  var prevEnd = shiftDate_(today, -7);
  var prevStart = shiftDate_(today, -13);

  var all = readAllTransactions_();

  var currIncome = 0;
  var currExpense = 0;
  var currCount = 0;
  var prevExpense = 0;
  var categoryMap = {};
  var walletMap = {
    'E-Wallet / QRIS': { income: 0, expense: 0 },
    Bank: { income: 0, expense: 0 },
    Cash: { income: 0, expense: 0 },
  };
  var currExpenses = [];

  for (var i = 0; i < all.length; i++) {
    var tx = all[i];
    if (tx.date >= currStart && tx.date <= today) {
      currCount++;
      if (!walletMap[tx.wallet]) {
        walletMap[tx.wallet] = { income: 0, expense: 0 };
      }
      if (tx.type === 'income') {
        currIncome += tx.amount;
        walletMap[tx.wallet].income += tx.amount;
      } else {
        currExpense += tx.amount;
        walletMap[tx.wallet].expense += tx.amount;
        categoryMap[tx.category] = (categoryMap[tx.category] || 0) + tx.amount;
        currExpenses.push(tx);
      }
    } else if (tx.date >= prevStart && tx.date <= prevEnd && tx.type === 'expense') {
      prevExpense += tx.amount;
    }
  }

  var net = currIncome - currExpense;
  var dailyAvg = Math.round(currExpense / 7);
  var balance = getBalanceSummary_(all);

  var wowText = 'N/A (belum ada data minggu lalu)';
  var wowColor = '#6B7280';
  if (prevExpense > 0) {
    var deltaPct = ((currExpense - prevExpense) / prevExpense) * 100;
    var sign = deltaPct > 0 ? '+' : '';
    wowText = sign + deltaPct.toFixed(1) + '% vs minggu lalu (' + formatIDR_(prevExpense) + ')';
    wowColor = deltaPct > 0 ? '#DC2626' : '#059669';
  } else if (currExpense === 0) {
    wowText = '0.0% vs minggu lalu';
  }

  var topCategories = Object.keys(categoryMap)
    .map(function (name) {
      var total = categoryMap[name];
      return {
        name: name,
        total: total,
        pct: currExpense > 0 ? (total / currExpense) * 100 : 0,
      };
    })
    .sort(function (a, b) {
      return b.total - a.total;
    })
    .slice(0, 3);

  var top5Expenses = currExpenses
    .sort(function (a, b) {
      return b.amount - a.amount;
    })
    .slice(0, 5);

  var rangeLabel = formatSubjectRange_(currStart, today);
  var subject =
    '[Weekly Money Report] ' + rangeLabel + ' | Net: ' + formatSignedIDR_(net);

  var htmlBody = buildWeeklyReportHtml_({
    rangeLabel: rangeLabel,
    currCount: currCount,
    currIncome: currIncome,
    currExpense: currExpense,
    net: net,
    currentBalance: balance.currentBalance,
    dailyAvg: dailyAvg,
    wowText: wowText,
    wowColor: wowColor,
    topCategories: topCategories,
    walletMap: walletMap,
    top5Expenses: top5Expenses,
  });

  MailApp.sendEmail({
    to: config.TARGET_EMAIL,
    subject: subject,
    htmlBody: htmlBody,
  });

  return { to: config.TARGET_EMAIL, subject: subject };
}

function buildWeeklyReportHtml_(d) {
  var netColor = d.net > 0 ? '#34D399' : d.net < 0 ? '#F87171' : '#F4F4F2';
  var hasCurrentBalance = typeof d.currentBalance === 'number' && isFinite(d.currentBalance);
  var balValue = hasCurrentBalance ? d.currentBalance : 0;
  var balColor = balValue < 0 ? '#F87171' : '#F4F4F2';

  var catRows = '';
  if (d.topCategories.length === 0) {
    catRows =
      '<tr><td style="padding:12px 0;color:#6B7280;font-size:13px;">Tidak ada pengeluaran minggu ini.</td></tr>';
  } else {
    for (var i = 0; i < d.topCategories.length; i++) {
      var c = d.topCategories[i];
      var widthPct = Math.max(4, Math.min(100, Math.round(c.pct)));
      catRows +=
        '<tr>' +
        '<td style="padding:8px 0;">' +
        '<table width="100%" cellpadding="0" cellspacing="0" border="0">' +
        '<tr>' +
        '<td style="font-size:13px;font-weight:600;color:#111827;">' +
        escapeHtml_(c.name) +
        '</td>' +
        '<td align="right" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;color:#111827;">' +
        formatIDR_(c.total) +
        ' <span style="color:#6B7280;font-size:12px;">(' +
        c.pct.toFixed(0) +
        '%)</span></td>' +
        '</tr>' +
        '<tr><td colspan="2" style="padding-top:6px;">' +
        '<div style="background:#E5E7EB;height:6px;border-radius:3px;overflow:hidden;">' +
        '<div style="background:#18181B;height:6px;width:' +
        widthPct +
        '%;border-radius:3px;"></div>' +
        '</div>' +
        '</td></tr>' +
        '</table>' +
        '</td>' +
        '</tr>';
    }
  }

  var walletRows = '';
  for (var w = 0; w < VALID_WALLETS.length; w++) {
    var wName = VALID_WALLETS[w];
    var wData = d.walletMap[wName] || { income: 0, expense: 0 };
    walletRows +=
      '<tr>' +
      '<td style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#111827;">' +
      escapeHtml_(wName) +
      '</td>' +
      '<td align="right" style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#059669;">+' +
      formatIDR_(wData.income) +
      '</td>' +
      '<td align="right" style="padding:8px 0;border-bottom:1px solid #F3F4F6;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#DC2626;">-' +
      formatIDR_(wData.expense) +
      '</td>' +
      '</tr>';
  }

  var top5Rows = '';
  if (d.top5Expenses.length === 0) {
    top5Rows =
      '<tr><td colspan="3" style="padding:12px 0;color:#6B7280;font-size:13px;">Belum ada pengeluaran minggu ini.</td></tr>';
  } else {
    for (var t = 0; t < d.top5Expenses.length; t++) {
      var tx = d.top5Expenses[t];
      var desc = tx.note ? tx.note : tx.category;
      top5Rows +=
        '<tr>' +
        '<td style="padding:9px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#111827;">' +
        '<div style="font-weight:600;">' +
        escapeHtml_(desc) +
        '</div>' +
        '<div style="font-size:11px;color:#6B7280;margin-top:2px;">' +
        escapeHtml_(tx.date) +
        ' · ' +
        escapeHtml_(tx.category) +
        ' · ' +
        escapeHtml_(tx.wallet) +
        '</div>' +
        '</td>' +
        '<td align="right" style="padding:9px 0;border-bottom:1px solid #F3F4F6;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;font-weight:600;color:#DC2626;white-space:nowrap;">-' +
        formatIDR_(tx.amount) +
        '</td>' +
        '</tr>';
    }
  }

  return (
    '<!doctype html><html><body style="margin:0;padding:16px;background:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Inter,Roboto,sans-serif;color:#111827;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:12px;overflow:hidden;">' +
    // Dark Matte Editorial Header
    '<tr><td style="background:#0E0E10;padding:24px 24px 20px 24px;">' +
    '<div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#8A8A8E;font-weight:600;">ABUSE MODE · WEEKLY MONEY REPORT</div>' +
    '<div style="margin-top:6px;font-size:13px;font-family:ui-monospace,Menlo,Consolas,monospace;color:#D4D4D8;">' +
    escapeHtml_(d.rangeLabel) +
    ' · ' +
    d.currCount +
    ' transaksi</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;">' +
    '<tr>' +
    '<td width="52%" valign="top" style="padding-right:10px;">' +
    '<div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#8A8A8E;">TOTAL SALDO SAAT INI</div>' +
    '<div style="margin-top:4px;font-size:24px;font-weight:700;font-family:ui-monospace,Menlo,Consolas,monospace;color:' +
    balColor +
    ';">' +
    formatBalanceIDR_(balValue) +
    '</div></td>' +
    '<td width="48%" valign="top" style="padding-left:12px;border-left:1px solid #1E1E22;">' +
    '<div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#8A8A8E;">NET CASHFLOW (7 HARI)</div>' +
    '<div style="margin-top:4px;font-size:20px;font-weight:700;font-family:ui-monospace,Menlo,Consolas,monospace;color:' +
    netColor +
    ';">' +
    formatSignedIDR_(d.net) +
    '</div></td>' +
    '</tr>' +
    '</table>' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;border-top:1px solid #1E1E22;padding-top:14px;">' +
    '<tr>' +
    '<td width="50%" style="padding-right:8px;">' +
    '<div style="font-size:11px;color:#8A8A8E;text-transform:uppercase;">Masuk</div>' +
    '<div style="margin-top:3px;font-size:16px;font-weight:600;font-family:ui-monospace,Menlo,Consolas,monospace;color:#34D399;">+' +
    formatIDR_(d.currIncome) +
    '</div></td>' +
    '<td width="50%" style="padding-left:12px;border-left:1px solid #1E1E22;">' +
    '<div style="font-size:11px;color:#8A8A8E;text-transform:uppercase;">Keluar</div>' +
    '<div style="margin-top:3px;font-size:16px;font-weight:600;font-family:ui-monospace,Menlo,Consolas,monospace;color:#F87171;">-' +
    formatIDR_(d.currExpense) +
    '</div></td>' +
    '</tr>' +
    '</table>' +
    '</td></tr>' +
    // WoW Delta & Daily Avg Strip
    '<tr><td style="padding:16px 24px;background:#FAFAFA;border-bottom:1px solid #E4E4E7;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr>' +
    '<td style="font-size:12px;color:#52525B;">Perubahan Pengeluaran (WoW)</td>' +
    '<td align="right" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:600;color:' +
    d.wowColor +
    ';">' +
    escapeHtml_(d.wowText) +
    '</td>' +
    '</tr>' +
    '<tr>' +
    '<td style="padding-top:6px;font-size:12px;color:#52525B;">Rata-rata keluar / hari</td>' +
    '<td align="right" style="padding-top:6px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:600;color:#111827;">' +
    formatIDR_(d.dailyAvg) +
    '/hr</td>' +
    '</tr>' +
    '</table>' +
    '</td></tr>' +
    // Top 3 Expense Categories
    '<tr><td style="padding:20px 24px 8px 24px;">' +
    '<div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#6B7280;margin-bottom:8px;">Top 3 Kategori Pengeluaran</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0">' +
    catRows +
    '</table>' +
    '</td></tr>' +
    // Wallet Breakdown
    '<tr><td style="padding:16px 24px 8px 24px;">' +
    '<div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#6B7280;margin-bottom:8px;">Breakdown Wallet</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr>' +
    '<th align="left" style="padding-bottom:6px;border-bottom:1px solid #E4E4E7;font-size:11px;color:#6B7280;font-weight:600;">Wallet</th>' +
    '<th align="right" style="padding-bottom:6px;border-bottom:1px solid #E4E4E7;font-size:11px;color:#6B7280;font-weight:600;">Masuk</th>' +
    '<th align="right" style="padding-bottom:6px;border-bottom:1px solid #E4E4E7;font-size:11px;color:#6B7280;font-weight:600;">Keluar</th>' +
    '</tr>' +
    walletRows +
    '</table>' +
    '</td></tr>' +
    // Top 5 Largest Expenses
    '<tr><td style="padding:16px 24px 20px 24px;">' +
    '<div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#6B7280;margin-bottom:8px;">Top 5 Pengeluaran Terbesar</div>' +
    '<table width="100%" cellpadding="0" cellspacing="0" border="0">' +
    top5Rows +
    '</table>' +
    '</td></tr>' +
    // Footer
    '<tr><td style="padding:14px 24px;background:#FAFAFA;border-top:1px solid #E4E4E7;font-size:11px;color:#71717A;text-align:center;">' +
    'Dikirim otomatis oleh Abuse Mode Personal Finance (Web + Telegram + Google Sheets).' +
    '</td></tr>' +
    '</table></body></html>'
  );
}

// ============================================================================
// One-Click Setup Helpers (Run manually from Apps Script Editor)
// ============================================================================

/**
 * Removes old triggers for sendWeeklyReport and schedules a weekly trigger
 * every Sunday at 20:00 WIB (Asia/Jakarta).
 */
function setupWeeklyTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'sendWeeklyReport') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('sendWeeklyReport')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(20)
    .inTimezone(TZ)
    .create();

  Logger.log('Weekly trigger aktif: setiap Minggu pukul 20:00 WIB (' + TZ + ').');
}

/**
 * Removes existing triggers for pollTelegramUpdates ONLY (leaves sendWeeklyReport untouched),
 * safely clears any Telegram webhook (dropping pending updates), and schedules a 1-minute
 * polling trigger.
 */
function setupPollingTrigger() {
  var config = getConfig_();
  if (!config.TELEGRAM_BOT_TOKEN) {
    throw new Error('TELEGRAM_BOT_TOKEN belum diisi di Script Properties.');
  }

  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'pollTelegramUpdates') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  var deleteUrl =
    'https://api.telegram.org/bot' +
    config.TELEGRAM_BOT_TOKEN +
    '/deleteWebhook?drop_pending_updates=true';

  var response = UrlFetchApp.fetch(deleteUrl, {
    method: 'post',
    muteHttpExceptions: true,
  });

  var code = response.getResponseCode();
  var body = response.getContentText();
  Logger.log('deleteWebhook HTTP ' + code + ': ' + body);

  var parsed = null;
  try {
    parsed = JSON.parse(body);
  } catch (err) {
    parsed = null;
  }

  if (code !== 200 || !parsed || !parsed.ok) {
    throw new Error(
      'Gagal menghapus webhook Telegram (HTTP ' + code + '): ' + body
    );
  }

  ScriptApp.newTrigger('pollTelegramUpdates')
    .timeBased()
    .everyMinutes(1)
    .create();

  Logger.log('Polling trigger aktif: pollTelegramUpdates setiap 1 menit.');
}

/**
 * @deprecated Webhook mode disabled due to Apps Script 302 redirect causing Telegram retry storms
 * and duplicate rows. Use setupPollingTrigger() instead.
 */
function setupTelegramWebhook() {
  var msg =
    'DEPRECATED: Webhook mode dinonaktifkan untuk mencegah Telegram 302 retry storm & duplikasi baris. Jalankan setupPollingTrigger().';
  Logger.log(msg);
  throw new Error(msg);
}

/**
 * Logs step-by-step instructions to find your Telegram numeric chat_id.
 */
function getMyChatIdHelp() {
  Logger.log(
    [
      'Cara mendapatkan ALLOWED_TELEGRAM_CHAT_ID:',
      '1. Buka Telegram dan cari bot @userinfobot',
      '2. Tekan Start atau kirim pesan apa saja ke @userinfobot',
      '3. Salin angka pada field "Id" (contoh: 123456789)',
      '4. Buka Project Settings -> Script Properties di Apps Script',
      '5. Tambahkan key ALLOWED_TELEGRAM_CHAT_ID dengan angka tersebut (tanpa spasi)',
    ].join('\n')
  );
}

// ============================================================================
// Formatting, Date & Sanitization Utilities
// ============================================================================

function getTodayJakarta_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
}

function shiftDate_(dateStr, deltaDays) {
  var parts = String(dateStr).split('-');
  var dt = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + deltaDays, 12, 0, 0)
  );
  return Utilities.formatDate(dt, 'UTC', 'yyyy-MM-dd');
}

function formatSubjectRange_(startStr, endStr) {
  var months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  var s = startStr.split('-');
  var e = endStr.split('-');
  var startFmt = s[2] + ' ' + months[Number(s[1]) - 1];
  var endFmt = e[2] + ' ' + months[Number(e[1]) - 1] + ' ' + e[0];
  return startFmt + ' - ' + endFmt;
}

function formatIDR_(amount) {
  var num = Math.abs(Math.round(Number(amount) || 0));
  var formatted = String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return 'Rp ' + formatted;
}

function formatBalanceIDR_(amount) {
  var num = Math.round(Number(amount) || 0);
  if (num < 0) return '-' + formatIDR_(num);
  return formatIDR_(num);
}

function formatSignedIDR_(amount) {
  var num = Math.round(Number(amount) || 0);
  if (num > 0) return '+' + formatIDR_(num);
  if (num < 0) return '-' + formatIDR_(num);
  return 'Rp 0';
}

function sanitizeDate_(val) {
  var s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return getTodayJakarta_();
}

function sanitizeCategory_(cat, type) {
  var c = String(cat || '').trim();
  var allowed = type === 'income' ? VALID_INCOME_CATEGORIES : VALID_EXPENSE_CATEGORIES;
  return allowed.indexOf(c) !== -1 ? c : 'Lainnya';
}

function sanitizeWallet_(wallet) {
  var w = String(wallet || '').trim();
  return VALID_WALLETS.indexOf(w) !== -1 ? w : 'E-Wallet / QRIS';
}

function generateId_(prefix) {
  return prefix + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function stripInternalRow_(tx) {
  return {
    id: tx.id,
    date: tx.date,
    type: tx.type,
    amount: tx.amount,
    category: tx.category,
    wallet: tx.wallet,
    note: tx.note,
    source: tx.source,
    created_at: tx.created_at,
  };
}

function compareTxDesc_(a, b) {
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  return String(b.created_at || '').localeCompare(String(a.created_at || ''));
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
