import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import { getHeaderTitle } from '@react-navigation/elements';
import { ChevronLeft } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * JS-rendered stack header. The native UINavigationBar back button does not
 * respond to taps on recent iOS builds, so we draw our own and call goBack().
 */
export function StackHeader({ navigation, route, options, back }: NativeStackHeaderProps) {
  const insets = useSafeAreaInsets();
  const title = getHeaderTitle(options, route.name);
  const right = options.headerRight?.({ tintColor: '#16181a', canGoBack: Boolean(back) });

  return (
    <View style={{ paddingTop: insets.top, backgroundColor: '#f4efe4' }}>
      <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
        <View style={{ width: 88, alignItems: 'flex-start' }}>
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回"
              hitSlop={12}
              onPress={() => navigation.goBack()}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingRight: 8, opacity: pressed ? 0.5 : 1 })}
            >
              <ChevronLeft color="#16181a" size={26} />
              <Text style={{ fontSize: 16, color: '#16181a' }}>返回</Text>
            </Pressable>
          ) : null}
        </View>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: '#16181a' }}>
          {title}
        </Text>
        <View style={{ width: 88, alignItems: 'flex-end' }}>{right}</View>
      </View>
    </View>
  );
}
