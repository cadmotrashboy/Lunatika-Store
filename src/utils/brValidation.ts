import { z } from 'zod';

/** Remove tudo que não for dígito numérico */
export function onlyDigits(value: string): string {
  return (value || '').replace(/\D/g, '');
}

/** Máscara de CPF: 000.000.000-00 */
export function maskCPF(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

/** Máscara de CNPJ: 00.000.000/0000-00 */
export function maskCNPJ(value: string): string {
  const digits = onlyDigits(value).slice(0, 14);
  return digits
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

/** Formata CPF (11 dígitos) ou CNPJ (14 dígitos) automaticamente */
export function formatCpfCnpj(value: string): string {
  const digits = onlyDigits(value);
  return digits.length > 11 ? maskCNPJ(digits) : maskCPF(digits);
}

/** Máscara de CEP: 00000-000 */
export function maskCEP(value: string): string {
  const digits = onlyDigits(value).slice(0, 8);
  return digits.replace(/(\d{5})(\d)/, '$1-$2');
}

/** Máscara de Telefone/WhatsApp: (00) 00000-0000 */
export function maskPhone(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  if (digits.length <= 10) {
    return digits
      .replace(/(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  }
  return digits
    .replace(/(\d{2})(\d)/, '($1) $2')
    .replace(/(\d{5})(\d)/, '$1-$2');
}

/**
 * Validação matemática oficial de CPF (Receita Federal — Módulo 11).
 * Rejeita CPFs com todos os dígitos iguais e verifica os 2 dígitos verificadores.
 */
export function isValidCPF(rawCpf: string): boolean {
  const cpf = onlyDigits(rawCpf);
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  return remainder === Number(cpf[10]);
}

/**
 * Validação matemática oficial de CNPJ (Receita Federal — Módulo 11).
 * Rejeita CNPJs com todos os dígitos iguais e verifica os 2 dígitos verificadores.
 */
export function isValidCNPJ(rawCnpj: string): boolean {
  const cnpj = onlyDigits(rawCnpj);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(cnpj[i]) * weights1[i];
  }
  let rem = sum % 11;
  const digit1 = rem < 2 ? 0 : 11 - rem;
  if (digit1 !== Number(cnpj[12])) return false;

  sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(cnpj[i]) * weights2[i];
  }
  rem = sum % 11;
  const digit2 = rem < 2 ? 0 : 11 - rem;
  return digit2 === Number(cnpj[13]);
}

/** Schema Zod completo para o cadastro ("Assinar o Pacto") e dados de envio */
export const pactSignupSchema = z.object({
  nome_completo: z
    .string()
    .trim()
    .min(3, 'Informe seu nome completo.'),
  email: z
    .string()
    .trim()
    .email('Informe um e-mail válido.'),
  password: z
    .string()
    .min(6, 'A senha secreta deve ter no mínimo 6 caracteres.'),
  cpf: z
    .string()
    .refine((val) => isValidCPF(val), 'CPF inválido. Verifique os dígitos informados.'),
  telefone: z
    .string()
    .refine(
      (val) => {
        const d = onlyDigits(val);
        return d.length === 10 || d.length === 11;
      },
      'Informe um telefone/WhatsApp válido com DDD.'
    ),
  cep: z
    .string()
    .refine((val) => onlyDigits(val).length === 8, 'CEP deve conter 8 dígitos.'),
  rua: z
    .string()
    .trim()
    .min(2, 'A rua (logradouro) é obrigatória.'),
  numero: z
    .string()
    .trim()
    .min(1, 'Informe o número (ou S/N).'),
  complemento: z.string().trim(),
  bairro: z
    .string()
    .trim()
    .min(2, 'O bairro é obrigatório.'),
  cidade: z
    .string()
    .trim()
    .min(2, 'A cidade é obrigatória.'),
  estado: z
    .string()
    .trim()
    .length(2, 'Use a sigla UF (ex: SP, RJ).')
    .transform((v) => v.toUpperCase()),
});

export type PactSignupFormData = z.infer<typeof pactSignupSchema>;

/** Schema Zod para a aba "Dados Cadastrais" dentro de O Santuário */
export const profileAddressSchema = z.object({
  nome_completo: z.string().trim().min(3, 'Informe seu nome completo.'),
  telefone: z.string().refine((val) => {
    const d = onlyDigits(val);
    return d.length === 10 || d.length === 11;
  }, 'Informe um telefone/WhatsApp válido com DDD.'),
  cep: z.string().refine((val) => onlyDigits(val).length === 8, 'CEP deve conter 8 dígitos.'),
  rua: z.string().trim().min(2, 'A rua (logradouro) é obrigatória.'),
  numero: z.string().trim().min(1, 'Informe o número (ou S/N).'),
  complemento: z.string().trim(),
  bairro: z.string().trim().min(2, 'O bairro é obrigatório.'),
  cidade: z.string().trim().min(2, 'A cidade é obrigatória.'),
  estado: z
    .string()
    .trim()
    .length(2, 'Use a sigla UF (ex: SP, RJ).')
    .transform((v) => v.toUpperCase()),
});

export type ProfileAddressFormData = z.infer<typeof profileAddressSchema>;

export interface StructuredAddress {
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
}

/** Faz parse seguro de endereco_padrao (JSON estruturado ou texto legado) */
export function parseStructuredAddress(raw?: string | null): StructuredAddress {
  const empty: StructuredAddress = {
    cep: '',
    rua: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    estado: '',
  };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as Partial<StructuredAddress>;
    if (parsed && typeof parsed === 'object') {
      return {
        cep: maskCEP(parsed.cep || ''),
        rua: parsed.rua || '',
        numero: parsed.numero || '',
        complemento: parsed.complemento || '',
        bairro: parsed.bairro || '',
        cidade: parsed.cidade || '',
        estado: (parsed.estado || '').toUpperCase().slice(0, 2),
      };
    }
  } catch {
    // Fallback para endereço salvo em texto plano legado
    const cepMatch = raw.match(/CEP\s*(\d{5}-?\d{3})/i);
    return {
      ...empty,
      cep: cepMatch ? maskCEP(cepMatch[1]) : '',
      rua: raw,
    };
  }
  return empty;
}
