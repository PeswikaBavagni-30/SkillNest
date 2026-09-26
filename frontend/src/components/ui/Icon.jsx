import {
  AlarmClock, Baby, BookOpen, Bot, Calendar, CalendarDays, Camera, ChefHat, Circle, CircleCheck,
  ClipboardList, CreditCard, Dumbbell, Eye, EyeOff, FileText, Files, FlaskConical, Globe, Hand,
  Hourglass, House, IdCard, Laptop, LayoutGrid, Lightbulb, Lock, LockKeyhole, Mail, MapPin, Megaphone,
  MessageCircle, Palette, Paperclip, PartyPopper, PenLine, Pencil, Phone, Plus, RefreshCw, Scissors,
  ScrollText, Search, ShieldCheck, Smartphone, Sparkles, SprayCan, Sprout, Star, Tag, Timer, Trash2,
  TriangleAlert, Truck, Upload, User, Users, Wallet, Wrench, Zap, Bell, BellOff,
  ArrowRight, ArrowUpRight, ChartColumn, Store,
  PanelRight, PanelLeft, PictureInPicture2, GripVertical, ChevronUp, ChevronDown, X, RotateCcw, LifeBuoy, Settings2, TrendingUp, Compass, Clock, Rocket, Target, ArrowLeft, ChevronLeft, ChevronRight,
} from "lucide-react";

const ICONS = {
  AlarmClock, Baby, BookOpen, Bot, Calendar, CalendarDays, Camera, ChefHat, Circle, CircleCheck,
  ClipboardList, CreditCard, Dumbbell, Eye, EyeOff, FileText, Files, FlaskConical, Globe, Hand,
  Hourglass, House, IdCard, Laptop, LayoutGrid, Lightbulb, Lock, LockKeyhole, Mail, MapPin, Megaphone,
  MessageCircle, Palette, Paperclip, PartyPopper, PenLine, Pencil, Phone, Plus, RefreshCw, Scissors,
  ScrollText, Search, ShieldCheck, Smartphone, Sparkles, SprayCan, Sprout, Star, Tag, Timer, Trash2,
  TriangleAlert, Truck, Upload, User, Users, Wallet, Wrench, Zap, Bell, BellOff,
  ArrowRight, ArrowUpRight, ChartColumn, Store,
  PanelRight, PanelLeft, PictureInPicture2, GripVertical, ChevronUp, ChevronDown, X, RotateCcw, LifeBuoy, Settings2, TrendingUp, Compass, Clock, Rocket, Target, ArrowLeft, ChevronLeft, ChevronRight,
};

/**
 * Line icon that inherits the surrounding text's size and color,
 * so it can sit anywhere an emoji used to.
 */
export default function Icon({ name, size = "1em", className = "", ...rest }) {
  const Component = ICONS[name] || Circle;
  return (
    <Component
      size={size}
      strokeWidth={2}
      className={`sn-icon ${className}`.trim()}
      aria-hidden="true"
      {...rest}
    />
  );
}
