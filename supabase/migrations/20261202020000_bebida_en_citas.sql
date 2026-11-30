-- Bebida de cortesía en las citas (2026-12-02).
--
-- Al reservar en línea, el cliente puede escoger una bebida (Café, Jugo,
-- Agua, Cerveza o Whisky) y el barbero la ve en su panel para tenerla lista
-- cuando el cliente llegue. Los servicios de niños/bebés (Kids Premium y
-- Baby Cut) no ofrecen bebida: el motor la descarta para esas citas.
--
-- Si la bebida es alcohólica (Cerveza o Whisky), la reserva en línea exige
-- una foto de la identificación del cliente como prueba de mayoría de edad
-- (18+): sin foto, el motor no crea la cita. La imagen (comprimida, el mismo
-- mecanismo de la foto de referencia de la cita) se guarda en drink_id_url
-- y SOLO se muestra dentro del panel del barbero; appointments ya está
-- protegida por RLS contra el acceso anónimo.
--
-- La bebida se guarda en su propia columna de appointments (drink) y la
-- identificación en drink_id_url. El JavaScript ya las mapea
-- (supabase-sync.js, extendFields) y, mientras esta migración no se aplique,
-- el push reintenta las citas sin esos campos para que ninguna reserva se
-- pierda; en local la bebida se ve igual. En cuanto las columnas existan,
-- empiezan a viajar al servidor sin tocar nada más.

alter table public.appointments
    add column if not exists drink text not null default '',
    add column if not exists drink_id_url text not null default '';
