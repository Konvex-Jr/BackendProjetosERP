import { copyFileSync, mkdtempSync, readdirSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const PASTA = path.resolve(__dirname, "../../migrations");

/**
 * Cópia da pasta de migrações só com as anteriores a `antesDe` (ex.: "032"). Os testes de uma migração antiga
 * conferem o estado logo depois dela; uma migração nova que mexe nos mesmos dados (a 032 junta os cargos e cria
 * períodos) não pode mudar o que eles conferem. A pasta fica no diretório temporário do sistema.
 */
export function pastaAte(antesDe: string): string {
    const destino = mkdtempSync(path.join(tmpdir(), `migracoes-ate-${antesDe}-`));
    for (const arquivo of readdirSync(PASTA).filter((a) => a.endsWith(".sql") && a < antesDe)) {
        copyFileSync(path.join(PASTA, arquivo), path.join(destino, arquivo));
    }
    return destino;
}
