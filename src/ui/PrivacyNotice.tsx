import type { ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BUSINESS, getBranch } from '@/core/config';
import { colors, font, space } from '@/ui/theme';

/**
 * AVISO DE PRIVACIDAD. Se muestra en dos rutas con el mismo texto: /privacidad (sin sesión: es el enlace público para las
 * tiendas App Store y Google Play y para los clientes, en https://<sitio>/privacidad) y /aviso-privacidad (con sesión,
 * desde "Mi cuenta"). Si cambia algo de lo que la app guarda o con quién lo comparte, hay que actualizar este texto y la fecha.
 */
const UPDATED = '4 de diciembre de 2026';

function H({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={styles.h}>
      {children}
    </Text>
  );
}
function P({ children }: { children: ReactNode }) {
  return <Text style={styles.p}>{children}</Text>;
}
function Li({ children }: { children: ReactNode }) {
  return <Text style={styles.li}>• {children}</Text>;
}

export default function PrivacyNotice() {
  const insets = useSafeAreaInsets();
  const address = getBranch('calimaya').address;
  const mail = () => Linking.openURL(`mailto:${BUSINESS.email}`);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, paddingBottom: insets.bottom + space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
      <Text style={styles.title}>Aviso de privacidad</Text>
      <Text style={styles.updated}>Última actualización: {UPDATED}</Text>

      <H>1. Quién es el responsable de tus datos</H>
      <P>
        {BUSINESS.name} (en adelante, «{BUSINESS.name}», «nosotros») es responsable del tratamiento de tus datos personales. Nuestro domicilio es {address}
      </P>
      <P>
        Para cualquier duda o solicitud sobre tus datos escríbenos a{' '}
        <Text style={styles.link} onPress={mail} accessibilityRole="link">
          {BUSINESS.email}
        </Text>
        .
      </P>

      <H>2. Qué datos recabamos</H>
      <Li>Datos de tu cuenta: nombre, celular, correo electrónico y contraseña (la contraseña se guarda cifrada; nadie del equipo puede leerla).</Li>
      <Li>Datos de entrega: calle, colonia, referencias, la ubicación de tu domicilio (coordenadas) y, si tu fraccionamiento lo pide, el nombre de la comunidad, cómo se entra y notas de acceso.</Li>
      <Li>Datos de tus pedidos: qué pediste, notas para la cocina, total, forma de pago, estado del pedido y el código de entrega.</Li>
      <Li>Datos de tus puntos y cupones: puntos que ganas y canjeas, y los cupones que usas.</Li>
      <Li>Ubicación del dispositivo, solo si lo autorizas, para saber si llegamos a tu domicilio y para que el repartidor te encuentre.</Li>
      <Li>Fotos: solo si decides adjuntar una captura de tu pase de acceso al fraccionamiento.</Li>
      <P>No recabamos datos personales sensibles. No guardamos los datos de tu tarjeta: el pago con tarjeta lo procesa Mercado Pago en su propia página.</P>

      <H>3. Para qué usamos tus datos</H>
      <P>Necesarias para darte el servicio:</P>
      <Li>Crear y mantener tu cuenta e identificarte al iniciar sesión.</Li>
      <Li>Recibir, preparar, cobrar y entregar tus pedidos, y avisarte cómo va tu pedido.</Li>
      <Li>Calcular si tu domicilio está dentro de la zona de envío y el costo del pedido.</Li>
      <Li>Llevar tus puntos, tus recompensas y tus cupones.</Li>
      <Li>Prevenir fraudes y errores, y cumplir obligaciones fiscales y contables.</Li>
      <P>
        No usamos tus datos para publicidad de terceros ni los vendemos. Si algún día quisiéramos usarlos para otra finalidad (por ejemplo, enviarte promociones), te lo
        pediremos antes.
      </P>

      <H>4. Con quién compartimos tus datos</H>
      <Li>Nuestro equipo: cocina, encargado y repartidores ven lo necesario para preparar y entregar tu pedido (tu nombre, celular, domicilio e indicaciones).</Li>
      <Li>Mercado Pago, para cobrar los pagos con tarjeta.</Li>
      <Li>Proveedores que nos prestan el servicio técnico de la app: Supabase (base de datos y cuentas), Netlify (versión web) y Resend (envío de correos con tu código de verificación).</Li>
      <Li>Autoridades, cuando una ley o una orden legal nos obligue.</Li>
      <P>Estos proveedores solo tratan tus datos para darnos el servicio.</P>

      <H>5. Cómo los protegemos</H>
      <P>
        La información viaja cifrada y cada persona solo puede ver sus propios datos: las reglas de seguridad de la base de datos lo exigen en cada consulta. El acceso del equipo depende
        de su cuenta y de su puesto.
      </P>

      <H>6. Tus derechos</H>
      <P>
        Tienes derecho a acceder a tus datos, rectificarlos, cancelarlos y oponerte a su uso (derechos ARCO), así como a retirar tu consentimiento. Para ejercerlos escríbenos a{' '}
        <Text style={styles.link} onPress={mail} accessibilityRole="link">
          {BUSINESS.email}
        </Text>{' '}
        desde el correo con el que te registraste, indicando tu nombre y lo que solicitas. Te respondemos en un máximo de 20 días hábiles. Es gratuito.
      </P>
      <P>
        Puedes eliminar tu cuenta tú mismo en la app, en «Mi cuenta», con el botón «Eliminar mi cuenta»; también puedes pedirlo por ese correo. Se borran tu cuenta, tu
        perfil y tus puntos. Los registros de pedidos se conservan por el tiempo que exijan las obligaciones fiscales y contables, pero sin tu nombre, celular ni domicilio.
      </P>
      <P>Si consideras que no atendimos bien tu solicitud, puedes acudir a la autoridad en la materia: la Secretaría Anticorrupción y Buen Gobierno.</P>

      <H>7. Cuánto tiempo los conservamos</H>
      <P>
        Mientras tengas tu cuenta, para poder darte el servicio. Cuando se cancele, borramos tus datos personales, salvo los registros que la ley nos obligue a conservar.
      </P>

      <H>8. Cookies y almacenamiento local</H>
      <P>
        La versión web y la app guardan en tu dispositivo lo necesario para mantener tu sesión y recordar tu carrito y tus preferencias. No usamos cookies de publicidad.
      </P>

      <H>9. Menores de edad</H>
      <P>La app es para personas mayores de edad. Los menores deben usarla con apoyo de su madre, padre o tutor.</P>

      <H>10. Cambios a este aviso</H>
      <P>Si este aviso cambia, publicaremos la nueva versión en esta misma página con su fecha de actualización.</P>

      <View style={{ height: space.xl }} />
      <Text style={styles.foot}>
        {BUSINESS.name} · {address}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.h1, fontWeight: '800', color: colors.brown },
  updated: { fontSize: font.small + 1, color: colors.textSoft, marginTop: space.xs, marginBottom: space.md },
  h: { fontSize: font.h3, fontWeight: '800', color: colors.brown, marginTop: space.xl, marginBottom: space.sm },
  p: { fontSize: font.body, color: colors.text, lineHeight: 25, marginBottom: space.sm },
  li: { fontSize: font.body, color: colors.text, lineHeight: 25, marginBottom: space.xs, paddingLeft: space.sm },
  link: { color: colors.brown, fontWeight: '800', textDecorationLine: 'underline' },
  foot: { fontSize: font.small + 1, color: colors.textSoft },
});
