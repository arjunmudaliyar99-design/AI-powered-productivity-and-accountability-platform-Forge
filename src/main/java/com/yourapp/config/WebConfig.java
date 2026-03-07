package com.yourapp.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Value("${file.upload.dir:uploads/}")
    private String uploadDir;

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations("file:" + uploadDir);

        registry.addResourceHandler("/static/**")
                .addResourceLocations("classpath:/static/");

        // Service worker MUST be served with no-cache so the browser always
        // fetches the latest version on every update check. If sw.js is cached
        // by the HTTP layer the installed PWA on a phone never detects new deploys.
        registry.addResourceHandler("/sw.js")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(CacheControl.noStore().mustRevalidate());

        // HTML entry points and main JS also served without cache so phones
        // that have the app installed always get the latest shell on refresh.
        registry.addResourceHandler("/dashboard.html", "/index.html", "/login.html", "/register.html")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(CacheControl.noStore().mustRevalidate());

        registry.addResourceHandler("/js/dashboard.js", "/js/api.js", "/js/auth.js")
                .addResourceLocations("classpath:/static/js/")
                .setCacheControl(CacheControl.noStore().mustRevalidate());
    }
}
