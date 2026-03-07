package com.yourapp.config;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.IOException;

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
    }

    /**
     * Force no-cache headers on sw.js, HTML entry points, and main JS files.
     * This ensures installed PWAs on phones always fetch the latest sw.js
     * on every update check — without it the browser serves a stale sw.js
     * from HTTP cache and the PWA never detects new deploys.
     */
    @Bean
    public FilterRegistrationBean<NoCacheFilter> noCacheFilter() {
        FilterRegistrationBean<NoCacheFilter> reg = new FilterRegistrationBean<>();
        reg.setFilter(new NoCacheFilter());
        reg.addUrlPatterns(
            "/sw.js",
            "/dashboard.html", "/index.html", "/login.html", "/register.html",
            "/js/dashboard.js", "/js/api.js", "/js/auth.js"
        );
        reg.setOrder(1);
        return reg;
    }

    public static class NoCacheFilter implements Filter {
        @Override
        public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain)
                throws IOException, ServletException {
            HttpServletResponse httpRes = (HttpServletResponse) res;
            httpRes.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            httpRes.setHeader("Pragma", "no-cache");
            httpRes.setDateHeader("Expires", 0);
            chain.doFilter(req, res);
        }
    }
}
