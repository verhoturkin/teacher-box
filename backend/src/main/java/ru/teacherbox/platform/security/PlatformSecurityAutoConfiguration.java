package ru.teacherbox.platform.security;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.nimbusds.jose.proc.SecurityContext;
import java.time.Clock;
import java.util.List;
import java.util.Set;
import javax.crypto.SecretKey;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletRequestWrapper;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import ru.teacherbox.platform.core.PlatformCoreAutoConfiguration;
import ru.teacherbox.platform.core.PlatformProperties;
import ru.teacherbox.shared.security.JwtClaims;
import ru.teacherbox.shared.settings.LiveProperties;

/**
 * Stateless API security based on HS256-signed access tokens.
 *
 * <p>URL conventions: {@code /api/auth/**} and {@code /api/public/**} are public, {@code /api/admin/**}
 * requires the administrator, {@code /api/teacher/**} the teacher, {@code /api/guardian/**} a guardian, the rest
 * of {@code /api/**} the teacher or a student (the administrator only reaches their own account, a guardian also
 * their photo, notices and messengers); everything else (SPA assets) is public. {@code EndpointRolesTest} keeps
 * the roles of every endpoint against a checked-in list.
 */
@AutoConfiguration(after = PlatformCoreAutoConfiguration.class, beforeName = {
        "org.springframework.boot.security.autoconfigure.SecurityAutoConfiguration",
        "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration",
        "org.springframework.boot.security.autoconfigure.web.servlet.ServletWebSecurityAutoConfiguration",
        "org.springframework.boot.security.autoconfigure.actuate.web.servlet.ManagementWebSecurityAutoConfiguration",
        "org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerAutoConfiguration",
        "org.springframework.boot.security.oauth2.server.resource.autoconfigure.web.OAuth2ResourceServerWebSecurityAutoConfiguration"
})
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@EnableConfigurationProperties(PlatformSecurityProperties.class)
public class PlatformSecurityAutoConfiguration {

    /** Signing key holder so that the key is resolved once for encoder and decoder. */
    record JwtSigningKey(SecretKey key) {
    }

    @Bean
    JwtSigningKey jwtSigningKey(PlatformProperties platform, PlatformSecurityProperties security) {
        return new JwtSigningKey(JwtSecretResolver.resolve(
                security.jwtSecret(), platform.dataDir().resolve("keys").resolve("jwt-hs256.key")));
    }

    @Bean
    JwtDecoder jwtDecoder(JwtSigningKey signingKey) {
        return NimbusJwtDecoder.withSecretKey(signingKey.key()).macAlgorithm(MacAlgorithm.HS256).build();
    }

    @Bean
    JwtEncoder jwtEncoder(JwtSigningKey signingKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<SecurityContext>(signingKey.key()));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /**
     * The SPA uses no inline scripts (critical CSS inlining is off in the Angular build); PrimeNG
     * needs inline styles. Images may come from https URLs in the teacher's Markdown. Sound plays from {@code blob:}
     * URLs (voice answers and audio files of homework, loaded with the session). Frames — the video players of
     * homework (ADR-0047).
     */
    static final String VIDEO_PLAYERS = "https://www.youtube-nocookie.com https://rutube.ru https://vkvideo.ru";
    static final String CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob:; "
            + "font-src 'self' data:; connect-src 'self'; frame-src 'self' " + VIDEO_PLAYERS + "; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
    static final String PERMISSIONS_POLICY =
            "camera=(self), microphone=(self), display-capture=(self), geolocation=()";

    private static final Set<String> LOOPBACK = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1");

    /** Every signed-in user, the administrator included, reaches their own account here. */
    static final String[] OWN_ACCOUNT = {"/api/me", "/api/me/password", "/api/me/language"};

    /**
     * The part of {@code /api/me/**} a guardian shares with the teacher and students (ADR-0069); the rest of the
     * cabinet is the student's own data, which a guardian reads through {@code /api/guardian/**}.
     */
    static final String[] GUARDIAN_CABINET = {"/api/me/avatar", "/api/me/notifications", "/api/me/notifications/**",
            "/api/me/channels", "/api/me/channels/**", "/api/me/push/**"};

    @Bean
    SecurityFilterChain apiSecurityFilterChain(HttpSecurity http, Environment environment, Clock clock)
            throws Exception {
        // read on every request: the administrator changes the limit without a restart (ADR-0056)
        LiveProperties<PlatformSecurityProperties> live = new LiveProperties<>(environment, PlatformSecurityProperties.class);
        JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName(JwtClaims.ROLE);
        authorities.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter authenticationConverter = new JwtAuthenticationConverter();
        authenticationConverter.setJwtGrantedAuthoritiesConverter(authorities);

        http
                // Stateless bearer-token API; the refresh cookie is SameSite=Strict (see ADR-0003).
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/**").permitAll()
                        // Resources behind secret links (e.g. calendar feeds) for clients that cannot sign in.
                        .requestMatchers("/api/public/**").permitAll()
                        // Browser errors are reported also before sign-in (rate-limited, see ClientErrorController).
                        .requestMatchers(HttpMethod.POST, "/api/client-errors").permitAll()
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/teacher/**").hasRole("TEACHER")
                        // A parent reads their children's data here only (ADR-0069).
                        .requestMatchers("/api/guardian/**").hasRole("GUARDIAN")
                        // The administrator has only their own account; the rest is for the teacher and students.
                        .requestMatchers(OWN_ACCOUNT).authenticated()
                        // Of the cabinet a parent has only their own account, photo, notices and messengers.
                        .requestMatchers(GUARDIAN_CABINET).hasAnyRole("TEACHER", "STUDENT", "GUARDIAN")
                        .requestMatchers("/api/**").hasAnyRole("TEACHER", "STUDENT")
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        // teacherbox update asks for a backup from inside the container (BackupEndpoint).
                        .requestMatchers(HttpMethod.POST, "/actuator/backup")
                        .access((authentication, context) -> new AuthorizationDecision(
                                isLoopback(context.getRequest())))
                        .requestMatchers("/actuator/**").denyAll()
                        .anyRequest().permitAll())
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(authenticationConverter))
                        .authenticationEntryPoint(ProblemSecurityHandlers.authenticationEntryPoint())
                        .accessDeniedHandler(ProblemSecurityHandlers.accessDeniedHandler()))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(ProblemSecurityHandlers.authenticationEntryPoint())
                        .accessDeniedHandler(ProblemSecurityHandlers.accessDeniedHandler()))
                .addFilterBefore(new AuthRateLimitFilter(() -> live.get().authRateLimit(), clock),
                        BearerTokenAuthenticationFilter.class)
                .headers(headers -> headers
                        .contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY))
                        .referrerPolicy(referrer -> referrer.policy(
                                ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy", PERMISSIONS_POLICY)));
        return http.build();
    }

    @Bean
    WebMvcConfigurer currentUserWebMvcConfigurer() {
        return new WebMvcConfigurer() {
            @Override
            public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
                resolvers.add(new CurrentUserArgumentResolver());
            }
        };
    }

    /**
     * The connection's own address: forward-headers-strategy wraps the request to take the address from
     * Forwarded / X-Forwarded-For, where nginx passes on whatever a client put first.
     */
    static boolean isLoopback(ServletRequest request) {
        while (request instanceof ServletRequestWrapper wrapper) {
            request = wrapper.getRequest();
        }
        return LOOPBACK.contains(request.getRemoteAddr());
    }
}
