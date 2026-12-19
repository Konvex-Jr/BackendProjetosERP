import RepositoryFactoryInterface from "../source/domain/interfaces/RepositoryFactoryInterface";
import MemoryRepositoryFactory from "../source/infra/repository/MemoryRepositoryFactory";
import CriarUsuario from "../source/useCases/pessoas/CriarUsuario";
import { compare } from "bcrypt";
import { cadastrarComSenha } from "./fixtures";
import LoginUsuario, { MENSAGEM_CREDENCIAIS_INVALIDAS } from "../source/useCases/auth/LoginUsuario";
import SenioridadeUsuario from "../source/domain/entity/SenioridadeUsuario";

// O `compare` de verdade, só que contado: os testes de tempo igual conferem quantas senhas o login comparou.
jest.mock("bcrypt", () => {
    const real = jest.requireActual("bcrypt");
    return { ...real, compare: jest.fn(real.compare) };
});

// Cada tentativa confere uma senha com bcrypt (uns 70 ms); os testes de limite fazem dezenas.
jest.setTimeout(30000);

describe("Caso de uso LoginUsuario", () => {
    let repositoryFactory: RepositoryFactoryInterface;
    let loginUsuario: LoginUsuario;

    const senhaUsuario = "Konvex@123";
    const dadosUsuario = {
        nome: "John",
        email: "john.doe@gmail.com.br",
        senioridade: new SenioridadeUsuario("pleno", "Pleno", 75),
        curso: "Engenharia Mecânica",
    };

    beforeEach(() => {
        repositoryFactory = new MemoryRepositoryFactory();
        loginUsuario = new LoginUsuario(repositoryFactory);
    });

    test("Deve gerar um token para usuário válido", async () => {
        await cadastrarComSenha(repositoryFactory as any, dadosUsuario, senhaUsuario);

        const output = await loginUsuario.execute({
            email: dadosUsuario.email,
            senha: senhaUsuario,
        });

        expect(output.token).toBeDefined();
    });

    test("Deve aceitar e-mail com maiúsculas e espaços", async () => {
        await cadastrarComSenha(repositoryFactory as any, dadosUsuario, senhaUsuario);

        const output = await loginUsuario.execute({
            email: "  John.Doe@Gmail.com.br ",
            senha: senhaUsuario,
        });

        expect(output.token).toBeDefined();
    });

    test("Deve falhar se o usuário não existir", async () => {
        await expect(
            loginUsuario.execute({
                email: "no.user@gmail.com.br",
                senha: "123456",
            }),
        ).rejects.toThrow(MENSAGEM_CREDENCIAIS_INVALIDAS);
    });

    test("Deve falhar se a senha estiver incorreta", async () => {
        await cadastrarComSenha(repositoryFactory as any, dadosUsuario, senhaUsuario);

        await expect(
            loginUsuario.execute({
                email: dadosUsuario.email,
                senha: "senhaErrada",
            }),
        ).rejects.toThrow(MENSAGEM_CREDENCIAIS_INVALIDAS);
    });

    test("Não deve permitir login de usuário inativo", async () => {
        await new CriarUsuario(repositoryFactory).execute({ ...dadosUsuario, ativo: false });

        await expect(
            loginUsuario.execute({
                email: dadosUsuario.email,
                senha: senhaUsuario,
            }),
        ).rejects.toThrow(MENSAGEM_CREDENCIAIS_INVALIDAS);
    });

    // Teste de invasão de 18/12/2026: sem conferir senha nenhuma, a resposta de e-mail inexistente saía em 4 ms
    // (contra 69 ms de conta real) e o tempo dizia quais e-mails têm conta.
    describe("tempo igual para conta que existe e que não existe", () => {
        const conferencias = compare as unknown as jest.Mock;

        beforeEach(() => conferencias.mockClear());

        test("e-mail inexistente também confere uma senha", async () => {
            await expect(loginUsuario.execute({ email: "ninguem@gmail.com.br", senha: "Qualquer@1" })).rejects.toThrow(
                MENSAGEM_CREDENCIAIS_INVALIDAS,
            );
            expect(conferencias).toHaveBeenCalledTimes(1);
        });

        test("conta inativa também confere uma senha, e a senha certa não entra", async () => {
            await new CriarUsuario(repositoryFactory).execute({ ...dadosUsuario, ativo: false });
            await expect(loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario })).rejects.toThrow(
                MENSAGEM_CREDENCIAIS_INVALIDAS,
            );
            expect(conferencias).toHaveBeenCalledTimes(1);
        });

        test("e-mail maior que 254 caracteres nem vai ao banco", async () => {
            const buscas = jest.spyOn(loginUsuario.usuarioRepository, "buscarPorEmail");
            await expect(loginUsuario.execute({ email: "a".repeat(300) + "@gmail.com.br", senha: "Qualquer@1" })).rejects.toThrow(
                MENSAGEM_CREDENCIAIS_INVALIDAS,
            );
            expect(buscas).not.toHaveBeenCalled();
            expect(conferencias).toHaveBeenCalledTimes(1);
        });
    });

    // Teste de invasão de 18/12/2026: o limite era só por endereço; vários endereços testavam a mesma conta sem parar.
    describe("limite por conta", () => {
        const errar = (email: string, ip: string) =>
            loginUsuario.execute({ email, senha: "errada" }, ip).then(
                () => "entrou",
                (erro) => erro.codigo as string,
            );

        beforeEach(async () => {
            await cadastrarComSenha(repositoryFactory as any, dadosUsuario, senhaUsuario);
        });

        test("20 erros na mesma conta, de endereços diferentes, param até a senha certa de um endereço novo", async () => {
            for (let ip = 1; ip <= 4; ip++) {
                for (let i = 0; i < 5; i++) expect(await errar(dadosUsuario.email, `10.0.0.${ip}`)).toBe("ACESSO_NAO_AUTORIZADO");
            }
            const bloqueado = await loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario }, "10.0.0.99").catch((e) => e);
            expect(bloqueado.codigo).toBe("MUITAS_TENTATIVAS");
            expect(bloqueado.esperaSegundos).toBeGreaterThan(0);
            expect(bloqueado.esperaSegundos).toBeLessThanOrEqual(15 * 60);
        });

        test("maiúsculas e espaços no e-mail contam para a mesma conta", async () => {
            const variantes = [dadosUsuario.email, dadosUsuario.email.toUpperCase(), ` ${dadosUsuario.email} `, "John.Doe@gmail.com.br"];
            for (let ip = 0; ip < 4; ip++) {
                for (let i = 0; i < 5; i++) await errar(variantes[ip], `10.0.1.${ip}`);
            }
            expect(await errar(dadosUsuario.email, "10.0.1.99")).toBe("MUITAS_TENTATIVAS");
        });

        test("a conta ao lado não é afetada, e e-mail que não existe bloqueia igual (sem revelar se existe)", async () => {
            for (let ip = 1; ip <= 4; ip++) {
                for (let i = 0; i < 5; i++) await errar("ninguem@konvexjr.com.br", `10.0.2.${ip}`);
            }
            expect(await errar("ninguem@konvexjr.com.br", "10.0.2.99")).toBe("MUITAS_TENTATIVAS");
            const sessao = await loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario }, "10.0.2.99");
            expect(sessao.token).toBeDefined();
        });

        test("19 erros não bloqueiam, e entrar zera a contagem da conta", async () => {
            for (let ip = 1; ip <= 4; ip++) {
                for (let i = 0; i < (ip === 4 ? 4 : 5); i++) await errar(dadosUsuario.email, `10.0.3.${ip}`);
            }
            expect((await loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario }, "10.0.3.50")).token).toBeDefined();
            for (let ip = 5; ip <= 7; ip++) {
                for (let i = 0; i < 5; i++) await errar(dadosUsuario.email, `10.0.3.${ip}`);
            }
            expect((await loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario }, "10.0.3.51")).token).toBeDefined();
        });

        // Revisão da sessão 30: o bloqueio era conferido antes de esperar a senha e a falha só contava depois.
        test("rajada simultânea não passa pelo limite: só 5 senhas são conferidas", async () => {
            (compare as jest.Mock).mockClear();
            const respostas = await Promise.all(Array.from({ length: 40 }, () => errar(dadosUsuario.email, "10.0.4.1")));
            expect(respostas.filter((r) => r === "ACESSO_NAO_AUTORIZADO")).toHaveLength(5);
            expect(respostas.filter((r) => r === "MUITAS_TENTATIVAS")).toHaveLength(35);
            expect(compare).toHaveBeenCalledTimes(5);
        });

        test("rajada de endereços diferentes para na conta: 20 senhas conferidas", async () => {
            (compare as jest.Mock).mockClear();
            const respostas = await Promise.all(Array.from({ length: 60 }, (_, i) => errar(dadosUsuario.email, `10.0.5.${i}`)));
            expect(respostas.filter((r) => r === "ACESSO_NAO_AUTORIZADO")).toHaveLength(20);
            expect(compare).toHaveBeenCalledTimes(20);
        });

        test("login certo não conta contra o endereço", async () => {
            for (let i = 0; i < 40; i++) {
                expect((await loginUsuario.execute({ email: dadosUsuario.email, senha: senhaUsuario }, "10.0.6.1")).token).toBeDefined();
            }
        });
    });
});
