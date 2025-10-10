import { format, parseISO, addMonths, startOfMonth, differenceInMonths, isSameMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { InstallmentInfo, RecurringTransaction, MonthlyProjection, InstallmentProjection } from "../shared/schema";

interface Transaction {
  id: string;
  description: string;
  amount: number;
  date: string;
  category?: string;
  currencyCode?: string;
  status?: string;
  accountType?: "CREDIT" | "CHECKING" | "SAVINGS";
  accountId?: string;
}

export function normalizeTransactionSign(transaction: Transaction): number {
  const amount = transaction.amount;
  const accountType = transaction.accountType;
  
  // IMPORTANTE: Os sinais da API já são contextuais!
  // Para cartão de crédito (CREDIT):
  // - Positivo = despesa (aumenta fatura)
  // - Negativo = pagamento/estorno (diminui fatura)
  // 
  // Para conta corrente/poupança (CHECKING/SAVINGS):
  // - Positivo = entrada de dinheiro (aumenta saldo)
  // - Negativo = saída de dinheiro (diminui saldo)
  //
  // NUNCA inverter o sinal - ele já representa o impacto correto!
  return amount;
}

export function detectInstallment(description: string): InstallmentInfo {
  const installmentRegex = /\s(\d+)\/(\d+)/;
  const match = description.match(installmentRegex);
  
  if (match) {
    const current = parseInt(match[1], 10);
    const total = parseInt(match[2], 10);
    
    return {
      hasInstallment: true,
      current,
      total,
      remaining: total - current,
    };
  }
  
  return {
    hasInstallment: false,
    current: 0,
    total: 0,
    remaining: 0,
  };
}

function getBaseDescription(description: string): string {
  return description.replace(/\s\d+\/\d+/, '').trim();
}

function areAmountsSimilar(amount1: number, amount2: number, tolerance: number = 0.05): boolean {
  const diff = Math.abs(amount1 - amount2);
  const avg = (Math.abs(amount1) + Math.abs(amount2)) / 2;
  return diff <= avg * tolerance;
}

export function detectRecurringPatterns(transactions: Transaction[]): RecurringTransaction[] {
  const creditTransactions = transactions.filter(t => t.accountType === "CREDIT" && t.amount > 0);
  
  const transactionsByMonth = new Map<string, Transaction[]>();
  creditTransactions.forEach(t => {
    const monthKey = format(parseISO(t.date), "yyyy-MM");
    if (!transactionsByMonth.has(monthKey)) {
      transactionsByMonth.set(monthKey, []);
    }
    transactionsByMonth.get(monthKey)!.push(t);
  });
  
  const sortedMonths = Array.from(transactionsByMonth.keys()).sort();
  
  const descriptionMap = new Map<string, {
    amounts: number[];
    months: string[];
    transactions: Transaction[];
  }>();
  
  creditTransactions.forEach(t => {
    const installmentInfo = detectInstallment(t.description);
    if (installmentInfo.hasInstallment) {
      return;
    }
    
    const baseDesc = getBaseDescription(t.description);
    
    if (!descriptionMap.has(baseDesc)) {
      descriptionMap.set(baseDesc, {
        amounts: [],
        months: [],
        transactions: []
      });
    }
    
    const entry = descriptionMap.get(baseDesc)!;
    const monthKey = format(parseISO(t.date), "yyyy-MM");
    
    if (!entry.months.includes(monthKey)) {
      entry.amounts.push(t.amount);
      entry.months.push(monthKey);
      entry.transactions.push(t);
    }
  });
  
  const recurring: RecurringTransaction[] = [];
  
  descriptionMap.forEach((data, description) => {
    // LÓGICA CORRETA DO DOCUMENTO:
    // Aceita recorrência se apareceu em ≥3 meses QUAISQUER (não precisa ser consecutivo)
    // Exemplo: Jan, Mar, Mai = 3 meses válidos mesmo com "buracos"
    if (data.months.length < 3) {
      return;
    }
    
    // Verifica se os valores são similares (mesma despesa recorrente)
    const avgAmount = data.amounts.reduce((sum, a) => sum + a, 0) / data.amounts.length;
    
    const allSimilar = data.amounts.every(amount => 
      areAmountsSimilar(amount, avgAmount)
    );
    
    if (allSimilar) {
      const sortedMonths = data.months.sort();
      const lastMonth = sortedMonths[sortedMonths.length - 1];
      const lastMonthDate = parseISO(lastMonth + "-01");
      const now = new Date();
      const monthsSinceLastOccurrence = differenceInMonths(now, lastMonthDate);
      
      // Considera ativo se ocorreu nos últimos 2 meses
      const isActive = monthsSinceLastOccurrence <= 2;
      
      recurring.push({
        description,
        amount: avgAmount,
        frequency: data.months.length,
        isActive,
        lastOccurrence: lastMonth,
      });
    }
  });
  
  return recurring.sort((a, b) => b.amount - a.amount);
}

export function calculateCurrentInvoice(transactions: Transaction[]): number {
  // Filtra apenas transações de cartão de crédito
  const creditTransactions = transactions.filter(t => t.accountType === "CREDIT");
  
  if (creditTransactions.length === 0) {
    return 0;
  }
  
  // LÓGICA CORRETA DO DOCUMENTO:
  // A fatura atual é a SOMA de todas as transações desde o último PAGAMENTO de fatura até hoje
  // 
  // Pagamentos de fatura aparecem como valores NEGATIVOS GRANDES (ex: -R$ 2.976,96)
  // Identificação: valor negativo significativo (> R$ 100 em módulo) OU descrição contendo "pagamento"
  
  // Ordena transações por data (mais antiga primeiro)
  const sortedTransactions = [...creditTransactions].sort((a, b) => 
    new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  
  // DEBUG: Mostra TODAS as transações negativas grandes para análise
  console.log('🔍 DEBUG - Transações negativas (< -100):');
  sortedTransactions.filter(t => t.amount < -100).forEach(t => {
    console.log(`  ${format(parseISO(t.date), 'dd/MM/yyyy')} - R$ ${t.amount.toFixed(2)} - ${t.description}`);
  });
  
  // Encontra o último pagamento de fatura
  // IMPORTANTE: Não confundir estornos/créditos com pagamentos!
  // Pagamento = valor negativo GRANDE (> R$ 1000) OU descrição contendo "pagamento"
  let lastPaymentIndex = -1;
  for (let i = sortedTransactions.length - 1; i >= 0; i--) {
    const t = sortedTransactions[i];
    const desc = (t.description || '').toLowerCase();
    
    // Pagamento precisa ser:
    // 1. Valor negativo E
    // 2. MUITO grande (> R$ 1000) OU descrição contendo "pagamento", "fatura", "pago", "pgt"
    const isPaymentByValue = t.amount < -1000; // Pagamentos são geralmente > R$ 1000
    const isPaymentByDescription = desc.includes('pagamento') || 
                                   desc.includes('fatura') || 
                                   desc.includes('pago') ||
                                   desc.includes('pgt');
    
    const isPayment = t.amount < 0 && (isPaymentByValue || isPaymentByDescription);
    
    if (isPayment) {
      lastPaymentIndex = i;
      console.log(`📍 Último pagamento encontrado: ${format(parseISO(t.date), 'dd/MM/yyyy')} - R$ ${t.amount.toFixed(2)} - ${t.description}`);
      break;
    }
  }
  
  // Se encontrou pagamento, pega transações após ele; senão, pega todas
  const cycleStartIndex = lastPaymentIndex >= 0 ? lastPaymentIndex + 1 : 0;
  const currentCycleTransactions = sortedTransactions.slice(cycleStartIndex);
  
  // Soma TODAS as transações do ciclo (positivas = despesas, negativas = estornos)
  // IMPORTANTE: Manter o sinal! Positivo aumenta fatura, negativo diminui
  const total = currentCycleTransactions.reduce((sum, t) => sum + t.amount, 0);
  
  const cycleStart = lastPaymentIndex >= 0 
    ? format(parseISO(sortedTransactions[lastPaymentIndex].date), 'dd/MM/yyyy')
    : 'início';
  
  console.log(`💰 Fatura atual (desde ${cycleStart}): ${currentCycleTransactions.length} transações, total R$ ${total.toFixed(2)}`);
  
  return total;
}

export function projectFutureInvoices(
  transactions: Transaction[], 
  months: number = 12
): MonthlyProjection[] {
  const creditTransactions = transactions.filter(t => t.accountType === "CREDIT" && t.amount > 0);
  
  const recurringPatterns = detectRecurringPatterns(transactions);
  const activeRecurring = recurringPatterns.filter(r => r.isActive);
  
  // LÓGICA CORRETA DO DOCUMENTO:
  // Consolidar parcelas por compra (descrição base) e pegar apenas a MAIS RECENTE
  // Evita duplicação de parcelas já pagas
  
  const installmentsByBase = new Map<string, Transaction>();
  
  creditTransactions.forEach(t => {
    const info = detectInstallment(t.description);
    if (!info.hasInstallment || info.remaining <= 0) {
      return;
    }
    
    const baseDesc = getBaseDescription(t.description);
    const existing = installmentsByBase.get(baseDesc);
    
    // Pega a parcela com maior X (mais recente)
    if (!existing) {
      installmentsByBase.set(baseDesc, t);
    } else {
      const existingInfo = detectInstallment(existing.description);
      if (info.current > existingInfo.current) {
        installmentsByBase.set(baseDesc, t);
      }
    }
  });
  
  const projections: MonthlyProjection[] = [];
  const now = new Date();
  
  for (let i = 0; i < months; i++) {
    const targetDate = addMonths(startOfMonth(now), i);
    const monthKey = format(targetDate, "yyyy-MM");
    const month = format(targetDate, "MMMM 'de' yyyy", { locale: ptBR });
    
    const installments: InstallmentProjection[] = [];
    
    // Para cada compra parcelada consolidada
    installmentsByBase.forEach((t, baseDesc) => {
      const info = detectInstallment(t.description);
      const transactionDate = parseISO(t.date);
      const transactionMonth = startOfMonth(transactionDate);
      const monthsSinceTransaction = differenceInMonths(targetDate, transactionMonth);
      
      // Projeta apenas as parcelas FUTURAS (após a parcela atual X)
      if (monthsSinceTransaction > 0 && monthsSinceTransaction <= info.remaining) {
        const futureParcelNumber = info.current + monthsSinceTransaction;
        
        installments.push({
          description: baseDesc,
          amount: t.amount,
          parcel: `${futureParcelNumber}/${info.total}`,
          currentParcel: futureParcelNumber,
          totalParcels: info.total,
        });
      }
    });
    
    const recurring: RecurringTransaction[] = activeRecurring.map(r => ({ ...r }));
    
    const installmentsTotal = installments.reduce((sum, inst) => sum + inst.amount, 0);
    const recurringTotal = recurring.reduce((sum, rec) => sum + rec.amount, 0);
    
    projections.push({
      month,
      monthKey,
      total: installmentsTotal + recurringTotal,
      installments,
      recurring,
      breakdown: {
        installmentsTotal,
        recurringTotal,
      },
    });
  }
  
  return projections;
}

export function calculateMonthlyProjections(transactions: Transaction[]) {
  const currentInvoiceTotal = calculateCurrentInvoice(transactions);
  const currentMonth = format(new Date(), "yyyy-MM");
  const currentMonthLabel = format(new Date(), "MMMM 'de' yyyy", { locale: ptBR });
  
  // LÓGICA CORRETA: Pega transações do CICLO atual (após último pagamento), não do mês calendário
  const creditTransactions = transactions.filter(t => t.accountType === "CREDIT");
  const sortedTransactions = [...creditTransactions].sort((a, b) => 
    new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  
  // Encontra último pagamento (mesma lógica de calculateCurrentInvoice)
  let lastPaymentIndex = -1;
  for (let i = sortedTransactions.length - 1; i >= 0; i--) {
    const t = sortedTransactions[i];
    const desc = (t.description || '').toLowerCase();
    
    const isPaymentByValue = t.amount < -1000;
    const isPaymentByDescription = desc.includes('pagamento') || 
                                   desc.includes('fatura') || 
                                   desc.includes('pago') ||
                                   desc.includes('pgt');
    
    const isPayment = t.amount < 0 && (isPaymentByValue || isPaymentByDescription);
    
    if (isPayment) {
      lastPaymentIndex = i;
      break;
    }
  }
  
  const cycleStartIndex = lastPaymentIndex >= 0 ? lastPaymentIndex + 1 : 0;
  const currentCycleTransactions = sortedTransactions.slice(cycleStartIndex).filter(t => t.amount > 0);
  
  const currentInstallments: InstallmentProjection[] = currentCycleTransactions
    .filter(t => detectInstallment(t.description).hasInstallment)
    .map(t => {
      const info = detectInstallment(t.description);
      return {
        description: getBaseDescription(t.description),
        amount: t.amount,
        parcel: `${info.current}/${info.total}`,
        currentParcel: info.current,
        totalParcels: info.total,
      };
    });
  
  const recurringPatterns = detectRecurringPatterns(transactions);
  const currentRecurring = currentCycleTransactions
    .filter(t => {
      const baseDesc = getBaseDescription(t.description);
      return recurringPatterns.some(r => r.description === baseDesc && r.isActive);
    })
    .map(t => {
      const baseDesc = getBaseDescription(t.description);
      const pattern = recurringPatterns.find(r => r.description === baseDesc)!;
      return {
        description: pattern.description,
        amount: t.amount,
        frequency: pattern.frequency,
        isActive: true,
        lastOccurrence: currentMonth,
      };
    });
  
  const currentInstallmentsTotal = currentInstallments.reduce((sum, i) => sum + i.amount, 0);
  const currentRecurringTotal = currentRecurring.reduce((sum, r) => sum + r.amount, 0);
  
  const currentMonthProjection: MonthlyProjection = {
    month: currentMonthLabel,
    monthKey: currentMonth,
    total: currentInvoiceTotal,
    installments: currentInstallments,
    recurring: currentRecurring,
    breakdown: {
      installmentsTotal: currentInstallmentsTotal,
      recurringTotal: currentRecurringTotal,
    },
  };
  
  const futureMonths = projectFutureInvoices(transactions, 12);
  
  return {
    currentMonth: currentMonthProjection,
    futureMonths: futureMonths.slice(1),
  };
}
