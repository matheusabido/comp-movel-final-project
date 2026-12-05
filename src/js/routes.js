import HomePage from '../pages/home.vue';
import NotePage from '../pages/note.vue';
import FriendsPage from '../pages/friends.vue';
import ProfilePage from '../pages/profile.vue';
import NotFoundPage from '../pages/404.vue';

export default [
  { path: '/', component: HomePage },
  { path: '/note/:id/', component: NotePage },
  { path: '/friends/', component: FriendsPage },
  { path: '/profile/', component: ProfilePage },
  { path: '/user/:userId/', component: ProfilePage },
  { path: '(.*)', component: NotFoundPage },
];
