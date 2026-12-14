export interface PaymentProviderRecord {
  id: string;
  name: string;
  group: 'card' | 'mor' | 'digital';
  badge: string;
  fee: string;
  eligibility?: string;
  reviewTime?: string;
  payout?: string;
  applyStatus?: 'not_applied' | 'in_review' | 'approved' | 'skipped';
  applyNote?: string;
  signupUrl: string;
  checkoutUrl: string;
  secretKey: string;
  enabled: boolean;
  is_primary?: boolean;
}

export const DEFAULT_PAYMENT_PROVIDERS: PaymentProviderRecord[] = [
  {
    id: 'stripe',
    name: 'Stripe',
    group: 'card',
    badge: '国际卡主渠道',
    fee: '2.9% + $0.30',
    eligibility: '❌ 需海外公司（美/港/新）',
    reviewTime: '1–3 工作日',
    payout: '当地银行 / Wise',
    applyStatus: 'not_applied',
    applyNote: '待注册海外公司后申请',
    signupUrl: 'https://dashboard.stripe.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: true,
    is_primary: true,
  },
  {
    id: 'waffo',
    name: 'Waffo（企业版）',
    group: 'card',
    badge: '全球本地支付',
    fee: '按通道计费',
    eligibility: '❌ 仅限美/新/港公司 KYB',
    reviewTime: '3–7 工作日',
    payout: '企业对公账户',
    applyStatus: 'skipped',
    applyNote: '仅支持美/新/港企业主体，暂跳过',
    signupUrl: 'https://www.waffo.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'pancake',
    name: 'Waffo Pancake',
    group: 'mor',
    badge: '个人独立开发者 MoR',
    fee: '3.9% + $0.50',
    eligibility: '✅ 大陆个人可申（免海外公司）',
    reviewTime: '1–3 工作日',
    payout: 'Wise / 银行卡',
    applyStatus: 'in_review',
    applyNote: '已提交 · 网站自检 & 域名邮箱全绿通过',
    signupUrl: 'https://waffo.ai/en',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'creem',
    name: 'Creem.io',
    group: 'mor',
    badge: '独立开发者友好 MoR',
    fee: '3.9% + $0.40',
    eligibility: '✅ 大陆个人可申（Sumsub KYC）',
    reviewTime: '1–3 工作日',
    payout: '银行卡 / 支付宝等',
    applyStatus: 'in_review',
    applyNote: '网站已过 · Sumsub KYC 审核中',
    signupUrl: 'https://www.creem.io/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'polar',
    name: 'Polar.sh',
    group: 'mor',
    badge: '开源/开发者产品 MoR',
    fee: '4% + $0.40',
    eligibility: '❌ 暂不支持中国大陆提现',
    reviewTime: '1–3 工作日',
    payout: 'Stripe Connect',
    applyStatus: 'skipped',
    applyNote: '暂不支持中国大陆提现，已跳过',
    signupUrl: 'https://polar.sh/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'dodopayments',
    name: 'Dodo Payments',
    group: 'mor',
    badge: '亚洲个人极友好 MoR',
    fee: '4% + $0.40',
    eligibility: '✅ 大陆个人可申（Persona KYC）',
    reviewTime: '1–3 工作日',
    payout: 'Wise USD ACH 直连',
    applyStatus: 'approved',
    applyNote: '已过审上线 · Live payments enabled（副通道）',
    signupUrl: 'https://dodopayments.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'paddle',
    name: 'Paddle',
    group: 'mor',
    badge: '老牌大额最稳 MoR',
    fee: '5% + $0.50',
    eligibility: '✅ 支持个人/个体（需合规页齐备）',
    reviewTime: '2–5 工作日',
    payout: 'Wise / Payoneer / 电汇',
    applyStatus: 'in_review',
    applyNote: '02 Verify your account 审核中',
    signupUrl: 'https://www.paddle.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'payhip',
    name: 'Payhip',
    group: 'digital',
    badge: '有 PayPal 即时开收 · 自动代扣 EU VAT',
    fee: '5% + PayPal',
    eligibility: '✅ 大陆个人可申（需绑 PayPal/Stripe）',
    reviewTime: '0 天（即时生效）',
    payout: 'PayPal 直收',
    applyStatus: 'approved',
    applyNote: '已上线 · PayPal+卡直付 & Webhook 已打通',
    signupUrl: 'https://payhip.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'gumroad',
    name: 'Gumroad',
    group: 'digital',
    badge: '零门槛秒开 · 冷启动测品',
    fee: '10%',
    eligibility: '✅ 大陆个人可申',
    reviewTime: '0 天（即时生效）',
    payout: 'PayPal / 银行卡',
    applyStatus: 'not_applied',
    applyNote: '备用（10% 费率偏高）',
    signupUrl: 'https://gumroad.com/',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
  {
    id: 'mor',
    name: '自定义 MoR / 备用收款',
    group: 'mor',
    badge: '任意外部 Payment Link',
    fee: '自定义',
    eligibility: '自定义',
    reviewTime: '即时',
    payout: '自定义',
    signupUrl: 'https://selfhostalt.com/admin',
    checkoutUrl: '',
    secretKey: '',
    enabled: false,
  },
];

export async function loadPaymentProviders(db: any): Promise<PaymentProviderRecord[]> {
  try {
    if (db) {
      const row = await db.prepare("SELECT value FROM settings WHERE key = 'payment_providers_json'").first();
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Ensure any newly added default providers are merged in, retired Lemon Squeezy is removed,
          // and static catalog metadata (name/group/badge/fee/signupUrl) stays up to date while preserving user config
          const defaultMap = new Map(DEFAULT_PAYMENT_PROVIDERS.map((d) => [d.id, d]));
          const filtered = parsed
            .filter((p: any) => p.id !== 'lemonsqueezy')
            .map((p: any) => {
              const def = defaultMap.get(p.id);
              const rawUrl = String(p.checkoutUrl || '');
              const isLegacyPersonalGumroad = /vetjackson\.gumroad\.com/i.test(rawUrl);
              const safeUrl = isLegacyPersonalGumroad ? '' : rawUrl;
              const safeEnabled = isLegacyPersonalGumroad ? false : Boolean(p.enabled);
              return def
                ? {
                    ...p,
                    checkoutUrl: safeUrl,
                    enabled: safeEnabled,
                    is_primary: isLegacyPersonalGumroad ? false : Boolean(p.is_primary),
                    name: def.name,
                    group: def.group,
                    badge: def.badge,
                    fee: def.fee,
                    eligibility: def.eligibility,
                    reviewTime: def.reviewTime,
                    payout: def.payout,
                    applyStatus: p.applyStatus || def.applyStatus || 'not_applied',
                    applyNote: p.applyNote !== undefined ? p.applyNote : (def.applyNote || ''),
                    signupUrl: def.signupUrl,
                  }
                : { ...p, checkoutUrl: safeUrl, enabled: safeEnabled };
            });
          const existingIds = new Set(filtered.map((p: any) => p.id));
          const merged = [...filtered];
          for (const def of DEFAULT_PAYMENT_PROVIDERS) {
            if (!existingIds.has(def.id)) merged.push(def);
          }
          return merged;
        }
      }
      // Backward compatibility: hydrate from legacy keys
      const { results } = await db
        .prepare(
          "SELECT key, value FROM settings WHERE key IN ('active_payment_provider', 'stripe_feature_url', 'stripe_webhook_secret', 'waffo_checkout_url', 'waffo_api_key', 'pancake_checkout_url', 'pancake_api_key', 'mor_checkout_url', 'mor_webhook_secret')"
        )
        .all();
      const map: Record<string, string> = {};
      for (const r of results || []) map[r.key] = r.value;
      const active = map.active_payment_provider || 'stripe';
      return DEFAULT_PAYMENT_PROVIDERS.map((p) => {
        let checkoutUrl = p.checkoutUrl;
        let secretKey = p.secretKey;
        if (p.id === 'stripe') {
          checkoutUrl = map.stripe_feature_url && !map.stripe_feature_url.includes('your-featured-listing-link') ? map.stripe_feature_url : '';
          secretKey = map.stripe_webhook_secret || '';
        } else if (p.id === 'waffo') {
          checkoutUrl = map.waffo_checkout_url || '';
          secretKey = map.waffo_api_key || '';
        } else if (p.id === 'pancake') {
          checkoutUrl = map.pancake_checkout_url || '';
          secretKey = map.pancake_api_key || '';
        } else if (p.id === 'mor') {
          checkoutUrl = map.mor_checkout_url || '';
          secretKey = map.mor_webhook_secret || '';
        }
        return {
          ...p,
          checkoutUrl,
          secretKey,
          enabled: p.enabled || Boolean(checkoutUrl),
          is_primary: p.id === active,
        };
      });
    }
  } catch {
    // fallback
  }
  return DEFAULT_PAYMENT_PROVIDERS;
}
