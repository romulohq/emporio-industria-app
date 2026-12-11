import { redirect } from "next/navigation";

// os Pedidos Osório têm uma aba por marca; a primeira é a do Empório do Pão
export default function PedidosOsorioPage() {
  redirect("/pedidos-osorio/pao");
}
