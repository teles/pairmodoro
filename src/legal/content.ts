/**
 * Texto das páginas de privacidade e de termos, nos três idiomas. Fica fora do pacote
 * principal: só carrega quando alguém abre uma dessas páginas.
 *
 * Mudou o que o app guarda ou mede? Atualize aqui, a data de `UPDATED` e o docs/security.md.
 */
import type { Locale } from '../i18n'

export interface LegalSection {
  title: string
  paragraphs: string[]
}

export interface LegalDoc {
  title: string
  intro: string
  sections: LegalSection[]
}

export type LegalKind = 'privacy' | 'terms'

export const UPDATED = '2026-12-29'
export const CONTACT_URL = 'https://github.com/teles/pairmodoro/issues'

export const LEGAL: Record<Locale, Record<LegalKind, LegalDoc>> = {
  'pt-BR': {
    privacy: {
      title: 'Privacidade',
      intro:
        'O Pairmodoro funciona sem conta. Esta página diz o que fica no seu aparelho, o que passa pelo servidor e por quanto tempo.',
      sections: [
        {
          title: 'No seu aparelho',
          paragraphs: [
            'O navegador guarda o seu apelido e a sua cor, uma chave sorteada na primeira visita (é ela que devolve o seu lugar na sala), as salas recentes, os hábitos com o histórico de dias, o histórico dos seus pomodoros (quantos você fez em cada dia) e as preferências de idioma, tema, som, avisos, tela ligada e confirmação antes de sair.',
            'Nada disso sai do aparelho por conta própria, e não usamos cookies. Apagar os dados do site no navegador apaga tudo, inclusive os hábitos e o histórico de pomodoros.',
          ],
        },
        {
          title: 'Na sala',
          paragraphs: [
            'A sala guarda o que as pessoas escrevem nela: o nome da sala, apelidos, meta, tarefas, respostas de "como foi o foco" e o chat. Quem está na sala vê tudo isso. O chat só existe durante a pausa e some quando o foco começa. O link da sala colado no WhatsApp, no Slack e afins mostra na prévia o nome da sala e a meta, e nada de quem está nela.',
            'A nota da sessão fica no servidor e só quem deu a nota vê. A sala inteira é apagada 7 dias depois da última atividade.',
          ],
        },
        {
          title: 'Avisos',
          paragraphs: [
            'Se você liga os avisos com a página fechada ou o lembrete de um hábito, o servidor guarda o endereço de avisos que o seu navegador cria e o idioma. Esse endereço é do serviço de avisos do próprio navegador (Google, Mozilla, Apple ou Microsoft), e o texto do aviso vai cifrado até o seu aparelho.',
            'No lembrete, o servidor também guarda o nome do hábito, o horário, os dias da semana, o fuso e o dia em que a meta foi cumprida, para não lembrar à toa, e o código do hábito neste aparelho, para o aviso abrir a sala dele. Os avisos da sala somem quando a sessão acaba; o lembrete, quando você o desliga ou apaga o hábito.',
          ],
        },
        {
          title: 'Medição de uso',
          paragraphs: [
            'O servidor avisa o PostHog, na União Europeia, quando algo relevante acontece: sala criada, pessoa entrou, foco começou, ciclo concluído, sessão encerrada, nota da sessão. Vão o tipo do acontecimento e números, como ciclo, pessoas presentes e minutos de foco. Ao fim de cada foco vai também o tempo de resposta da conexão de cada um e quanto o relógio de cada um se atrasaria sem o acerto, para conferir que todos ouvem a virada juntos. Quando a visita chega de um site conhecido (Product Hunt, LinkedIn, TabNews, GitHub, Hacker News, X ou um buscador), a sala criada diz qual; o endereço de onde você veio não é enviado.',
            'Nunca vão endereço ou nome da sala, apelidos, metas, tarefas, chat nem IP. Cada pessoa aparece como um código derivado da chave do navegador, sem volta para a chave. Nenhum script de medição roda no seu navegador.',
          ],
        },
        {
          title: 'Slack',
          paragraphs: [
            'Numa sala criada pelo /pairmodoro, o servidor guarda o workspace, o canal, a mensagem da sala e quem pediu aviso, como códigos do Slack. Tudo isso é apagado junto com a sala.',
          ],
        },
        {
          title: 'Assistentes de IA',
          paragraphs: [
            'Um assistente de IA conectado ao Pairmodoro (pelo endereço /mcp) pode criar uma sala e, com o link, dizer como ela está. Ele vê o mesmo que a página de convite: nome da sala, fase, meta e apelidos de quem está lá. Tarefas e chat ficam de fora, e o servidor não guarda nada a mais por isso.',
          ],
        },
        {
          title: 'Hospedagem',
          paragraphs: [
            'O site e as salas rodam na Cloudflare. Os registros técnicos do servidor não guardam IP nem endereço de sala. A Cloudflare trata o tráfego para entregar o site e barrar ataques, segundo a política de privacidade dela.',
            'Não vendemos dados nem usamos nada do que você escreve para anúncios.',
          ],
        },
        {
          title: 'Contato',
          paragraphs: ['Dúvidas ou pedidos sobre os seus dados: abra uma conversa no repositório do projeto no GitHub.'],
        },
      ],
    },
    terms: {
      title: 'Termos de uso',
      intro: 'Usar o Pairmodoro é aceitar estes termos. São curtos, como o app.',
      sections: [
        {
          title: 'O serviço',
          paragraphs: [
            'O Pairmodoro é gratuito e oferecido como está, sem garantia de que vai estar sempre no ar ou sem erros. Ele pode mudar, ganhar limites ou deixar de existir.',
          ],
        },
        {
          title: 'Salas',
          paragraphs: [
            'Entra na sala quem tem o link: repasse com cuidado. A pessoa admin controla o relógio e pode tirar alguém da sala. Uma sala parada por 7 dias é apagada.',
          ],
        },
        {
          title: 'O que você escreve',
          paragraphs: [
            'Apelido, meta, tarefas e chat são seus, e você responde por eles. Eles aparecem para quem está na sala.',
            'Não use o Pairmodoro para nada ilegal, para assediar pessoas, mandar spam ou atrapalhar o serviço, como criar salas em massa ou contornar os limites. Salas usadas assim podem ser apagadas.',
          ],
        },
        {
          title: 'Hábitos e avisos',
          paragraphs: [
            'Hábitos ficam só no seu aparelho: trocar de aparelho ou limpar o navegador apaga o histórico. Avisos e lembretes dependem do navegador e do sistema, e podem atrasar ou não chegar.',
          ],
        },
        {
          title: 'Marcas',
          paragraphs: [
            'Pomodoro® e Pomodoro Technique® são marcas registradas de Francesco Cirillo. O Pairmodoro não tem relação com ele, não é endossado por ele e respeita essas marcas.',
          ],
        },
        {
          title: 'Responsabilidade',
          paragraphs: [
            'Na medida em que a lei permite, o Pairmodoro não responde por perdas causadas pelo uso do app ou por ele ficar fora do ar.',
          ],
        },
        {
          title: 'Mudanças e contato',
          paragraphs: [
            'Estes termos podem mudar; a data no alto da página diz quando foi a última vez. Dúvidas: abra uma conversa no repositório do projeto no GitHub.',
          ],
        },
      ],
    },
  },
  en: {
    privacy: {
      title: 'Privacy',
      intro:
        'Pairmodoro works without an account. This page says what stays on your device, what goes through the server and for how long.',
      sections: [
        {
          title: 'On your device',
          paragraphs: [
            'Your browser keeps your nickname and color, a key drawn on your first visit (it gives you your seat back in the room), recent rooms, your habits with their day history, your pomodoro history (how many you did each day), and your language, theme, sound, notification, screen-awake and confirm-before-leaving preferences.',
            'None of this leaves the device on its own, and we use no cookies. Clearing the site data in your browser deletes all of it, habits and pomodoro history included.',
          ],
        },
        {
          title: 'In the room',
          paragraphs: [
            'A room keeps what people write in it: the room name, nicknames, goal, tasks, "how did your focus go" answers and the chat. Everyone in the room sees all of it. The chat only exists during the break and disappears when the focus starts. A room link pasted in WhatsApp, Slack and the like shows the room name and goal in its preview, and nothing about who is in it.',
            'Your session rating stays on the server and only you see it. The whole room is deleted 7 days after its last activity.',
          ],
        },
        {
          title: 'Notifications',
          paragraphs: [
            "If you turn on notifications with the page closed or a habit reminder, the server keeps the notification address your browser creates and your language. That address belongs to your browser's own notification service (Google, Mozilla, Apple or Microsoft), and the notification text travels encrypted to your device.",
            'For a reminder, the server also keeps the habit name, the time, the days of the week, your time zone and the day the goal was met, so it does not remind you for nothing, and the habit’s code on this device, so the notification opens its room. Room notifications go away when the session ends; a reminder, when you turn it off or delete the habit.',
          ],
        },
        {
          title: 'Usage measurement',
          paragraphs: [
            'The server tells PostHog, in the European Union, when something relevant happens: room created, person joined, focus started, cycle completed, session ended, session rating. What goes is the kind of event and numbers, such as cycle, people present and focus minutes. At the end of each focus it also sends each person’s connection response time and how far behind their clock would be without the correction, to check that everyone hears the turn together. When the visit comes from a known site (Product Hunt, LinkedIn, TabNews, GitHub, Hacker News, X or a search engine), the room you create says which one; the address you came from is not sent.',
            'Room address or name, nicknames, goals, tasks, chat and IP never go. Each person shows up as a code derived from the browser key, with no way back to the key. No measurement script runs in your browser.',
          ],
        },
        {
          title: 'Slack',
          paragraphs: [
            'In a room created with /pairmodoro, the server keeps the workspace, the channel, the room message and who asked to be notified, as Slack codes. All of it is deleted with the room.',
          ],
        },
        {
          title: 'AI assistants',
          paragraphs: [
            'An AI assistant connected to Pairmodoro (through the /mcp address) can create a room and, given its link, tell how it is going. It sees the same as the invite page: room name, phase, goal and the nicknames of who is there. Tasks and chat stay out, and the server keeps nothing extra because of it.',
          ],
        },
        {
          title: 'Hosting',
          paragraphs: [
            "The site and the rooms run on Cloudflare. The server's technical logs keep no IP or room address. Cloudflare handles the traffic to deliver the site and stop attacks, under its own privacy policy.",
            'We do not sell data or use anything you write for ads.',
          ],
        },
        {
          title: 'Contact',
          paragraphs: ["Questions or requests about your data: open an issue in the project's GitHub repository."],
        },
      ],
    },
    terms: {
      title: 'Terms of use',
      intro: 'Using Pairmodoro means accepting these terms. They are short, like the app.',
      sections: [
        {
          title: 'The service',
          paragraphs: [
            'Pairmodoro is free and offered as is, with no guarantee that it will always be up or free of errors. It may change, get limits or stop existing.',
          ],
        },
        {
          title: 'Rooms',
          paragraphs: [
            'Anyone with the link can enter the room: share it with care. The admin controls the clock and can remove someone from the room. A room idle for 7 days is deleted.',
          ],
        },
        {
          title: 'What you write',
          paragraphs: [
            'Nickname, goal, tasks and chat are yours, and you are responsible for them. They show up for everyone in the room.',
            'Do not use Pairmodoro for anything illegal, to harass people, send spam or disrupt the service, such as creating rooms in bulk or getting around the limits. Rooms used that way may be deleted.',
          ],
        },
        {
          title: 'Habits and notifications',
          paragraphs: [
            'Habits live only on your device: switching devices or clearing the browser deletes their history. Notifications and reminders depend on the browser and the system, and may be late or not arrive.',
          ],
        },
        {
          title: 'Trademarks',
          paragraphs: [
            'Pomodoro® and Pomodoro Technique® are registered trademarks of Francesco Cirillo. Pairmodoro is not affiliated with or endorsed by him, and respects these trademarks.',
          ],
        },
        {
          title: 'Liability',
          paragraphs: [
            'To the extent the law allows, Pairmodoro is not liable for losses caused by using the app or by it being down.',
          ],
        },
        {
          title: 'Changes and contact',
          paragraphs: [
            "These terms may change; the date at the top of the page says when they last did. Questions: open an issue in the project's GitHub repository.",
          ],
        },
      ],
    },
  },
  es: {
    privacy: {
      title: 'Privacidad',
      intro:
        'Pairmodoro funciona sin cuenta. Esta página dice qué queda en tu dispositivo, qué pasa por el servidor y por cuánto tiempo.',
      sections: [
        {
          title: 'En tu dispositivo',
          paragraphs: [
            'El navegador guarda tu apodo y tu color, una clave sorteada en la primera visita (es la que te devuelve tu lugar en la sala), las salas recientes, los hábitos con su historial de días, el historial de tus pomodoros (cuántos hiciste cada día) y las preferencias de idioma, tema, sonido, avisos, pantalla encendida y confirmación antes de salir.',
            'Nada de esto sale del dispositivo por sí solo, y no usamos cookies. Borrar los datos del sitio en el navegador lo borra todo, incluidos los hábitos y el historial de pomodoros.',
          ],
        },
        {
          title: 'En la sala',
          paragraphs: [
            'La sala guarda lo que las personas escriben en ella: el nombre de la sala, apodos, meta, tareas, respuestas de "cómo fue el foco" y el chat. Quien está en la sala ve todo eso. El chat solo existe durante la pausa y desaparece cuando empieza el foco. El enlace de la sala pegado en WhatsApp, Slack y similares muestra en la vista previa el nombre de la sala y la meta, y nada de quién está en ella.',
            'La nota de la sesión queda en el servidor y solo la ve quien la dio. La sala entera se borra 7 días después de la última actividad.',
          ],
        },
        {
          title: 'Avisos',
          paragraphs: [
            'Si activas los avisos con la página cerrada o el recordatorio de un hábito, el servidor guarda la dirección de avisos que crea tu navegador y el idioma. Esa dirección es del servicio de avisos del propio navegador (Google, Mozilla, Apple o Microsoft), y el texto del aviso viaja cifrado hasta tu dispositivo.',
            'En el recordatorio, el servidor también guarda el nombre del hábito, la hora, los días de la semana, la zona horaria y el día en que cumpliste la meta, para no recordarte en vano, y el código del hábito en este dispositivo, para que el aviso abra su sala. Los avisos de la sala desaparecen cuando termina la sesión; el recordatorio, cuando lo desactivas o borras el hábito.',
          ],
        },
        {
          title: 'Medición de uso',
          paragraphs: [
            'El servidor avisa a PostHog, en la Unión Europea, cuando pasa algo relevante: sala creada, persona entró, foco empezó, ciclo completado, sesión terminada, nota de la sesión. Van el tipo de evento y números, como ciclo, personas presentes y minutos de foco. Al final de cada foco van también el tiempo de respuesta de la conexión de cada uno y cuánto se atrasaría el reloj de cada uno sin el ajuste, para comprobar que todos oyen el cambio a la vez. Cuando la visita llega de un sitio conocido (Product Hunt, LinkedIn, TabNews, GitHub, Hacker News, X o un buscador), la sala creada dice cuál; la dirección de la que vienes no se envía.',
            'Nunca van la dirección ni el nombre de la sala, apodos, metas, tareas, chat ni IP. Cada persona aparece como un código derivado de la clave del navegador, sin vuelta a la clave. Ningún script de medición corre en tu navegador.',
          ],
        },
        {
          title: 'Slack',
          paragraphs: [
            'En una sala creada con /pairmodoro, el servidor guarda el workspace, el canal, el mensaje de la sala y quién pidió aviso, como códigos de Slack. Todo se borra junto con la sala.',
          ],
        },
        {
          title: 'Asistentes de IA',
          paragraphs: [
            'Un asistente de IA conectado a Pairmodoro (por la dirección /mcp) puede crear una sala y, con el enlace, decir cómo va. Ve lo mismo que la página de invitación: nombre de la sala, fase, meta y apodos de quienes están. Las tareas y el chat quedan fuera, y el servidor no guarda nada más por eso.',
          ],
        },
        {
          title: 'Alojamiento',
          paragraphs: [
            'El sitio y las salas corren en Cloudflare. Los registros técnicos del servidor no guardan IP ni dirección de sala. Cloudflare trata el tráfico para entregar el sitio y frenar ataques, según su propia política de privacidad.',
            'No vendemos datos ni usamos nada de lo que escribes para anuncios.',
          ],
        },
        {
          title: 'Contacto',
          paragraphs: ['Dudas o pedidos sobre tus datos: abre una conversación en el repositorio del proyecto en GitHub.'],
        },
      ],
    },
    terms: {
      title: 'Términos de uso',
      intro: 'Usar Pairmodoro es aceptar estos términos. Son cortos, como la app.',
      sections: [
        {
          title: 'El servicio',
          paragraphs: [
            'Pairmodoro es gratuito y se ofrece tal cual, sin garantía de que esté siempre en línea o sin errores. Puede cambiar, tener límites o dejar de existir.',
          ],
        },
        {
          title: 'Salas',
          paragraphs: [
            'Entra a la sala quien tiene el enlace: compártelo con cuidado. La persona admin controla el reloj y puede sacar a alguien de la sala. Una sala parada por 7 días se borra.',
          ],
        },
        {
          title: 'Lo que escribes',
          paragraphs: [
            'Apodo, meta, tareas y chat son tuyos, y tú respondes por ellos. Aparecen para quien está en la sala.',
            'No uses Pairmodoro para nada ilegal, para acosar a personas, enviar spam o perjudicar el servicio, como crear salas en masa o saltarse los límites. Las salas usadas así pueden borrarse.',
          ],
        },
        {
          title: 'Hábitos y avisos',
          paragraphs: [
            'Los hábitos quedan solo en tu dispositivo: cambiar de dispositivo o limpiar el navegador borra el historial. Avisos y recordatorios dependen del navegador y del sistema, y pueden retrasarse o no llegar.',
          ],
        },
        {
          title: 'Marcas',
          paragraphs: [
            'Pomodoro® y Pomodoro Technique® son marcas registradas de Francesco Cirillo. Pairmodoro no tiene relación con él, no está respaldado por él y respeta esas marcas.',
          ],
        },
        {
          title: 'Responsabilidad',
          paragraphs: [
            'En la medida en que la ley lo permite, Pairmodoro no responde por pérdidas causadas por el uso de la app o porque esté fuera de línea.',
          ],
        },
        {
          title: 'Cambios y contacto',
          paragraphs: [
            'Estos términos pueden cambiar; la fecha arriba de la página dice cuándo fue la última vez. Dudas: abre una conversación en el repositorio del proyecto en GitHub.',
          ],
        },
      ],
    },
  },
}
