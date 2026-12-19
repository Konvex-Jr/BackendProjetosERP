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
});
