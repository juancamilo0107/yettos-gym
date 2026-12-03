-- Datos iniciales: configuración del gimnasio y métodos de pago.

insert into public.gym_settings (
  id, name, slogan, address, phone, whatsapp, city, schedule,
  reminder_days, active_members_goal, monthly_income_goal, whatsapp_template
) values (
  1,
  'Yettos Gym',
  'Salud y Vida',
  'Club Deportivo Apex Sport, entre la piscina Minuto de Dios y la bomba Petrobras, por la vía hacia Aguablanca, antes de pasar La Tauramenera',
  '3114656382',
  '3114656382',
  'Tauramena, Casanare',
  '[
    {"days": "Lunes a viernes", "hours": "4:30 a. m. a 12:00 m. y 3:00 p. m. a 10:00 p. m."},
    {"days": "Sábados", "hours": "8:00 a. m. a 12:00 m."},
    {"days": "Festivos", "hours": "4:00 p. m. a 9:00 p. m."},
    {"days": "Domingos", "hours": "Cerrado"}
  ]'::jsonb,
  '{3,2,0}',
  300,
  null,
  E'Hola {nombre} 👋, te saluda Yettos Gym.\nTu plan {plan} vence el {fecha_vencimiento}.\nValor de la renovación: {valor}.\n\nPuedes pagar por:\n{medios_pago}\n\n¡Te esperamos! 💪 Yettos Gym, Salud y Vida.'
);

insert into public.payment_methods (name, details, is_cash, sort_order) values
  ('Efectivo', '', true, 1),
  ('Bancolombia', 'Cuenta de ahorros 36925384369', false, 2),
  ('Nequi', '3114656382', false, 3),
  ('Daviplata', '3114656382', false, 4);
