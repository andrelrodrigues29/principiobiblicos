import { useState } from "react";
import { useFeedback } from "./ui";

/** Salvar/excluir com aviso de sucesso, mensagem de erro e confirmação — usado nas telas de configuração. */
export function useSaver(reload: () => void) {
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>, okMsg: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast(okMsg);
      reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function remove(title: string, message: string, fn: () => Promise<unknown>) {
    if (!(await confirm({ title, message, confirmLabel: "Excluir", danger: true }))) return;
    try {
      await fn();
      toast("Excluído.");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erro ao excluir.", "error");
    }
  }
  return { busy, error, setError, run, remove };
}
