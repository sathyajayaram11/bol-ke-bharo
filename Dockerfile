# Bol Ke Bharo is a static web app: no build step, no secret keys.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public /usr/share/nginx/html
EXPOSE 3000
