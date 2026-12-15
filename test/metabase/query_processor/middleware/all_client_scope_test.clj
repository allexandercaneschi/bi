(ns metabase.query-processor.middleware.all-client-scope-test
  (:require
   [clojure.test :refer :all]
   [metabase.api.common :as api]
   [metabase.parameters.dashboard :as params.dashboard]
   [metabase.query-processor.middleware.all-client-scope :as all-client-scope]))

(def ^:private config
  {:12 {:codes    {:erp "6,7,23" :zabbix "30" :tactical "Tecmar" :wazuh "cli_tecmar"
                   :cpanel "tecmar,grupotecmarprote"}
        :services {:auditoria false :navegacao false :hospedagem false}}
   :13 {:codes    {:erp "40" :wazuh "cli_outro" :cpanel "allte584"}
        :services {:auditoria true :hospedagem true}}})

(defn- native-query [sql & {:keys [tags parameters]}]
  (cond-> {:lib/type :mbql/query
           :database 1
           :stages   [{:lib/type      :mbql.stage/native
                       :native        sql
                       :template-tags (vec tags)}]}
    parameters (assoc :parameters parameters)))

(def ^:private client-tag
  {:name "all_cliente" :display-name "Cliente" :type :text :id "tag-1"})

(defn- client-param [value]
  {:type :category :value value :target [:variable [:template-tag "all_cliente"]]})

(defn- scope! [query & {:keys [user-id superuser? client-group]}]
  (binding [api/*current-user-id* user-id
            api/*is-superuser?*   (boolean superuser?)]
    (with-redefs [all-client-scope/normalized-config     (fn
                                                           ([] (#'all-client-scope/normalized-config* config))
                                                           ([raw] (#'all-client-scope/normalized-config* raw)))
                  all-client-scope/user-client-group-id  (fn [_ _] client-group)
                  all-client-scope/resolve-group-name    (fn [selected _config]
                                                           ({"grupo tecmar" "12" "outro" "13"} selected))]
      (all-client-scope/apply-client-scope query))))

(defn- sql-of [query]
  (get-in query [:stages 0 :native]))

(deftest no-markers-test
  (testing "perguntas sem marcadores passam sem mudança, mesmo sem usuário"
    (let [q (native-query "SELECT 1")]
      (is (= q (scope! q))))))

(deftest client-user-test
  (testing "usuário de cliente usa os códigos do próprio grupo e ignora o filtro enviado"
    (let [q (native-query "SELECT * FROM A WHERE C IN (__ALL_ERP__) /* {{all_cliente}} */"
                          :tags [client-tag]
                          :parameters [(client-param "Outro")])
          r (scope! q :user-id 5 :client-group 12)]
      (is (= "SELECT * FROM A WHERE C IN (6,7,23) /*  */" (sql-of r)))
      (is (empty? (get-in r [:stages 0 :template-tags])))
      (is (empty? (:parameters r)))))
  (testing "serviço não contratado bloqueia para o cliente"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"não contratado"
                          (scope! (native-query "SELECT * FROM __ALL_WAZUH__.eventos") :user-id 5 :client-group 12))))
  (testing "serviço contratado libera"
    (is (= "SELECT * FROM cli_outro.eventos"
           (sql-of (scope! (native-query "SELECT * FROM __ALL_WAZUH__.eventos") :user-id 5 :client-group 13))))))

(deftest cpanel-hospedagem-test
  (testing "cliente com hospedagem contratada recebe só as contas cPanel do próprio grupo"
    (is (= "SELECT * FROM bi.caixas WHERE usuario = ANY(string_to_array('allte584', ','))"
           (sql-of (scope! (native-query "SELECT * FROM bi.caixas WHERE usuario = ANY(string_to_array('__ALL_CPANEL__', ','))")
                           :user-id 5 :client-group 13)))))
  (testing "cliente sem hospedagem contratada é bloqueado"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"não contratado"
                          (scope! (native-query "SELECT * FROM bi.caixas WHERE usuario = ANY(string_to_array('__ALL_CPANEL__', ','))")
                                  :user-id 5 :client-group 12))))
  (testing "equipe vê as contas do cliente escolhido, contratado ou não, com várias contas"
    (let [q (native-query "SELECT * FROM bi.contas WHERE usuario = ANY(string_to_array('__ALL_CPANEL__', ',')) /* {{all_cliente}} */"
                          :tags [client-tag]
                          :parameters [(client-param ["Grupo Tecmar"])])]
      (is (= "SELECT * FROM bi.contas WHERE usuario = ANY(string_to_array('tecmar,grupotecmarprote', ',')) /*  */"
             (sql-of (scope! q :user-id 1 :superuser? true)))))))

(deftest staff-user-test
  (testing "equipe escolhe o cliente pelo filtro e vê serviços não contratados"
    (let [q (native-query "SELECT * FROM __ALL_WAZUH__.e WHERE g = __ALL_ZABBIX__ /* {{all_cliente}} */"
                          :tags [client-tag]
                          :parameters [(client-param ["Grupo Tecmar"])])]
      (is (= "SELECT * FROM cli_tecmar.e WHERE g = 30 /*  */"
             (sql-of (scope! q :user-id 1 :superuser? true))))))
  (testing "valor padrão da variável é usado quando nada é enviado"
    (let [q (native-query "SELECT __ALL_ERP__ /* {{all_cliente}} */"
                          :tags [(assoc client-tag :default "Outro")])]
      (is (= "SELECT 40 /*  */" (sql-of (scope! q :user-id 1))))))
  (testing "sem cliente escolhido a consulta falha"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"Selecione um cliente"
                          (scope! (native-query "SELECT __ALL_ERP__") :user-id 1)))))

(deftest fail-closed-test
  (testing "sem usuário (link público) a consulta falha"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"usuários logados"
                          (scope! (native-query "SELECT __ALL_ERP__") :user-id nil))))
  (testing "código não configurado falha"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"não está configurado"
                          (scope! (native-query "SELECT __ALL_BACULA__") :user-id 5 :client-group 12))))
  (testing "nomes de grupo do Zabbix com barra são aceitos"
    (is (= "SELECT 'Clientes/Tecmar'"
           (binding [api/*current-user-id* 5]
             (with-redefs [all-client-scope/normalized-config    (fn [& _] {"12" {:codes {"zabbix" "Clientes/Tecmar"} :services {}}})
                           all-client-scope/user-client-group-id (fn [_ _] 12)]
               (get-in (all-client-scope/apply-client-scope (native-query "SELECT '__ALL_ZABBIX__'"))
                       [:stages 0 :native]))))))
  (testing "comentário SQL (--) é recusado"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"não permitidos"
                          (binding [api/*current-user-id* 5]
                            (with-redefs [all-client-scope/normalized-config    (fn [& _] {"12" {:codes {"erp" "6 -- x"} :services {}}})
                                          all-client-scope/user-client-group-id (fn [_ _] 12)]
                              (all-client-scope/apply-client-scope (native-query "SELECT __ALL_ERP__")))))))
  (testing "valores com aspas ou ponto e vírgula são recusados"
    (is (thrown-with-msg? clojure.lang.ExceptionInfo #"não permitidos"
                          (binding [api/*current-user-id* 5]
                            (with-redefs [all-client-scope/normalized-config    (fn [& _] {"12" {:codes {"erp" "1); DROP TABLE x;--"} :services {}}})
                                          all-client-scope/user-client-group-id (fn [_ _] 12)]
                              (all-client-scope/apply-client-scope (native-query "SELECT __ALL_ERP__"))))))))

(deftest normalized-config-test
  (is (= {"12" {:codes {"erp" "6,7,23" "zabbix" "30" "tactical" "Tecmar" "wazuh" "cli_tecmar"
                        "cpanel" "tecmar,grupotecmarprote"}
                :services {"auditoria" false "navegacao" false "hospedagem" false}}
          "13" {:codes {"erp" "40" "wazuh" "cli_outro" "cpanel" "allte584"}
                :services {"auditoria" true "hospedagem" true}}}
         (#'all-client-scope/normalized-config* config))))

(deftest client-group-names-for-staff-test
  (testing "cliente não recebe a lista de clientes; sem login também não"
    (with-redefs [all-client-scope/user-client-group-id (fn [_ _] 12)]
      (binding [api/*current-user-id* 5]
        (is (nil? (all-client-scope/client-group-names-for-staff)))))
    (binding [api/*current-user-id* nil]
      (is (nil? (all-client-scope/client-group-names-for-staff))))))

(deftest staff-selected-client-binding-test
  (testing "lista de filtro segue o cliente do painel (ligado) acima do padrão da variável"
    (let [q (native-query "SELECT __ALL_ERP__ /* {{all_cliente}} */"
                          :tags [(assoc client-tag :default "Grupo Tecmar")])]
      (binding [all-client-scope/*staff-selected-client* ["Outro"]]
        (is (= "SELECT 40 /*  */" (sql-of (scope! q :user-id 1))))))))

(def ^:private colaborador-tag
  {:name "colaborador" :display-name "Colaborador" :type :text :id "tag-2"})

(defn- constraint [tag value]
  {:id (str "p-" tag) :type :string/= :value value :target [:variable [:template-tag tag]]})

(deftest list-constraints-test
  (let [q (native-query "SELECT DISTINCT d FROM t WHERE c IN (__ALL_ERP__) [[AND colaborador = {{colaborador}}]] /* {{all_cliente}} */"
                        :tags [client-tag colaborador-tag])]
    (testing "lista recebe os outros filtros ligados que tem como variável; os que ela não tem ficam de fora"
      (let [r (binding [all-client-scope/*list-constraints* [(constraint "colaborador" ["ana"])
                                                             (constraint "programa" ["Excel"])]]
                (scope! q :user-id 5 :client-group 12))]
        (is (= [(constraint "colaborador" ["ana"])] (get-in r [:stages 0 :parameters])))
        (is (= "SELECT DISTINCT d FROM t WHERE c IN (6,7,23) [[AND colaborador = {{colaborador}}]] /*  */" (sql-of r)))))
    (testing "o Cliente nunca vem dos filtros encadeados: cliente continua preso ao próprio grupo"
      (let [r (binding [all-client-scope/*list-constraints* [(constraint "all_cliente" ["Outro"])]]
                (scope! q :user-id 5 :client-group 12))]
        (is (empty? (get-in r [:stages 0 :parameters])))
        (is (re-find #"IN \(6,7,23\)" (sql-of r)))))
    (testing "valor já enviado para a variável não é trocado"
      (let [q2 (assoc-in q [:stages 0 :parameters] [(constraint "colaborador" ["bia"])])
            r  (binding [all-client-scope/*list-constraints* [(constraint "colaborador" ["ana"])]]
                 (scope! q2 :user-id 5 :client-group 12))]
        (is (= [(constraint "colaborador" ["bia"])] (get-in r [:stages 0 :parameters])))))
    (testing "sem filtros encadeados nada muda nos parâmetros"
      (is (empty? (get-in (scope! q :user-id 5 :client-group 12) [:stages 0 :parameters]))))))

(defn- dash-param [id slug type target]
  {:id id :slug slug :type type :mappings [{:target target}]})

(deftest list-constraints-from-dashboard-test
  (let [dash {:resolved-params
              {"p-colab" (dash-param "p-colab" "colaborador" :string/= [:variable [:template-tag "colaborador"]])
               "p-comp"  (dash-param "p-comp" "computador" :string/= [:variable [:template-tag "computador"]])
               "p-sub"   (dash-param "p-sub" "subcategoria" :string/= [:dimension [:template-tag "subcategoria"]])
               "p-per"   (dash-param "p-per" "periodo" :date/all-options [:dimension [:template-tag "periodo"]])
               "p-cli"   (dash-param "p-cli" "cliente" :category [:variable [:template-tag "all_cliente"]])}}
        by-id (fn [cs] (into {} (map (juxt :id identity)) cs))
        r     (by-id (#'params.dashboard/list-constraints
                      dash "p-colab"
                      {"p-colab" "ana" "p-comp" "PC-1" "p-sub" "ERP" "p-per" "past30days" "p-cli" "Outro"}))]
    (testing "o próprio filtro e o Cliente ficam de fora"
      (is (= #{"p-comp" "p-sub" "p-per"} (set (keys r)))))
    (testing "variável de texto recebe o valor como veio"
      (is (= "PC-1" (:value (r "p-comp")))))
    (testing "filtro de campo de texto recebe lista; filtro de data continua texto"
      (is (= ["ERP"] (:value (r "p-sub"))))
      (is (= "past30days" (:value (r "p-per")))))
    (testing "valor que já é lista não é embrulhado de novo"
      (is (= ["ERP" "CRM"]
             (:value ((by-id (#'params.dashboard/list-constraints dash "p-colab" {"p-sub" ["ERP" "CRM"]})) "p-sub")))))))
