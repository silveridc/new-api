package authz

func init() {
	RegisterResource(ResourceDefinition{
		Resource: "user", LabelKey: "User Management",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read users", DescriptionKey: "View user accounts and their settings.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage users", DescriptionKey: "Create, edit, and manage user accounts.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "billing", LabelKey: "Billing Management",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read billing", DescriptionKey: "View billing records, plans, and subscriptions.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage billing", DescriptionKey: "Manage billing plans, orders, and subscriptions.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "model", LabelKey: "Model Management",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read models", DescriptionKey: "View model and vendor configuration.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage models", DescriptionKey: "Create, edit, and synchronize models and vendors.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "deployment", LabelKey: "Deployment Management",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read deployments", DescriptionKey: "View deployments and price estimates.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage deployments", DescriptionKey: "Create, edit, test, and delete deployments.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "log", LabelKey: "Logs and Analytics",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read logs", DescriptionKey: "View logs, usage statistics, and operational data.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "redemption", LabelKey: "Redemption Codes",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read redemption codes", DescriptionKey: "View redemption codes.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage redemption codes", DescriptionKey: "Create, edit, and delete redemption codes.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "group", LabelKey: "Group Management",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read groups", DescriptionKey: "View groups and prefill groups.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage groups", DescriptionKey: "Create, edit, and delete prefill groups.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "ui_deployment", LabelKey: "Interface Deployment",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read interface deployment", DescriptionKey: "View interface deployment settings.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage interface deployment", DescriptionKey: "Change interface deployment settings.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
	RegisterResource(ResourceDefinition{
		Resource: "oidc", LabelKey: "OIDC Clients",
		Actions: []ActionDefinition{
			{Action: ActionRead, LabelKey: "Read OIDC clients", DescriptionKey: "View OIDC client configuration.", DefaultRoles: []string{BuiltInRoleAdmin}},
			{Action: ActionWrite, LabelKey: "Manage OIDC clients", DescriptionKey: "Create, edit, and rotate OIDC clients.", DefaultRoles: []string{BuiltInRoleAdmin}},
		},
	})
}
