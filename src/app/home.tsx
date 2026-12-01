import { useAuth } from '@/context/AuthContext';
import HomeScreen from '@/screens/HomeScreen';
import AslabScreen from '@/screens/AslabScreen';
export default function Home() { const { isAslab } = useAuth(); return isAslab ? <AslabScreen /> : <HomeScreen />; }
