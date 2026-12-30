/** Os dois carros da Fábrica Osório: cada um tem a sua rota, montada na aba "Todas as marcas" de Rotas. */
export const CARS = [1, 2] as const;

export const carName = (car: number) => `Carro ${car}`;

/** Posição da loja dentro do carro; quem ainda não foi ordenada (entrou pela aba da marca) fica no fim do turno. */
export const carOrder = (day: { car_position?: number | null; position: number }) => day.car_position ?? 1000 + day.position;
