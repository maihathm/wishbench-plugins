import messages from './cli-messages.json' with { type: 'json' };

export function cliLang() {
  const base = (process.env.LANG || '').split(/[-_.]/)[0].toLowerCase();
  if (base === 'zh') return 'zh-CN';
  return Object.hasOwn(messages, base) ? base : 'vi';
}

export function cliText(key) {
  const dict = messages[cliLang()];
  return dict && Object.hasOwn(dict, key) ? dict[key] : key;
}
