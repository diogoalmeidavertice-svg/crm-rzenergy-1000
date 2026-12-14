import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { CLIENT_CONTACT_TITLE } from "../shared/constants";

export const contactAppointment = z.object({
  date: z.iso.date("Data inválida."),
  time: z.iso.time({ precision: -1, error: "Hora inválida." }),
});

export function contactEventValues(
  client: { id: number; ownerId: number | null },
  appointment: z.infer<typeof contactAppointment>,
) {
  if (client.ownerId === null) {
    throw new ORPCError("BAD_REQUEST", { message: "Atribua e guarde um responsável na ficha antes de marcar o contacto." });
  }
  return { date: appointment.date, time: appointment.time, title: CLIENT_CONTACT_TITLE, clientId: client.id, ownerId: client.ownerId };
}