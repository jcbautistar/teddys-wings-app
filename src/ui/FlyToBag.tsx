import { createContext, useCallback, useEffect, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Image, Platform, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';

type Fly = (from: { x: number; y: number }, image?: ImageSourcePropType) => void;
const Ctx = createContext<Fly>(() => {});

const SIZE = 56;
const native = Platform.OS !== 'web';

type Flight = { id: number; x: number; y: number; image?: ImageSourcePropType };

/** Al agregar un producto, una miniatura "vuela" desde donde tocaste hasta la bolsa (la barra del carrito, abajo). */
export function FlyToBagProvider({ children }: { children: ReactNode }) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const nextId = useRef(1);
  const fly = useCallback<Fly>((from, image) => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (reduce) return;
        const id = nextId.current++;
        setFlights((f) => [...f, { id, x: from.x, y: from.y, image }]);
      });
  }, []);
  const done = useCallback((id: number) => setFlights((f) => f.filter((x) => x.id !== id)), []);
  const value = useMemo(() => fly, [fly]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {flights.map((f) => (
          <Flying key={f.id} flight={f} onDone={() => done(f.id)} />
        ))}
      </View>
    </Ctx.Provider>
  );
}

function Flying({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const [t] = useState(() => new Animated.Value(0));
  const { width, height } = Dimensions.get('window');
  const toX = width / 2;
  const toY = height - 70; // la barra del carrito
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 650, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: native }).start(onDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dx = toX - flight.x;
  const dy = toY - flight.y;
  return (
    <Animated.View
      style={[
        styles.bubble,
        {
          left: flight.x - SIZE / 2,
          top: flight.y - SIZE / 2,
          opacity: t.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
          transform: [
            { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
            // sube un poquito y cae: arco corto
            { translateY: t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, -40, dy] }) },
            { scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) },
          ],
        },
      ]}
    >
      {flight.image ? <Image source={flight.image} style={styles.img} resizeMode="cover" /> : <Text style={{ fontSize: 30 }}>🍗</Text>}
    </Animated.View>
  );
}

export const useFlyToBag = () => useContext(Ctx);

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#F2B134',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  img: { width: SIZE, height: SIZE },
});
