'use strict';

var VERSUS_TRIGGER_EVENTS = [ 'GameState_OnMatchStart' ];

var VERSUS_DEBUG_DELAY = 0;

var VERSUS_DURATION = 7;

// Game modes that get the intro, as GameStateAPI.GetGameModeInternalName reports them.
// Competitive = 'competitive', Wingman = 'scrimcomp2v2'. The console shows the name of any mode that gets skipped.
var VERSUS_ALLOWED_MODES = [ 'competitive', 'scrimcomp2v2' ];

// Make the first round's freeze time last as long as the intro is on screen on top of its normal length, so the
// intro doesn't eat into it (needs VERSUS_DURATION > 0). mp_freezetime is read when the round restarts, so it has to be
// raised BEFORE the match starts: it is raised on level start and put back right after the intro is triggered.
// Supported modes only. A level that is never started from warmup is put back after VERSUS_FREEZE_ARM_TIMEOUT seconds.
var VERSUS_EXTEND_FREEZETIME = true;
var VERSUS_FREEZE_ARM_TIMEOUT = 180;

// The older approach: raise sv_warmup_to_freezetime_delay. That only moves the start of the MATCH later (it is "delay
// between end of warmup and start of match", default 4, clamped 3-20), it does not touch freeze time. Off.
var VERSUS_DELAY_FREEZETIME = false;

// Sound played when the intro starts ('' = no sound). Each time versus.js plays it the console shows
// "sound: <name>", so a sound you hear without that line comes from some other script.
var VERSUS_SOUND = 'UIPanorama.TeamIntro';

var VERSUS_FALLBACK_DELAY = 5;

var VERSUS_COOLDOWN_EXTRA = 10;
var VERSUS_FREEZETIME_FALLBACK = 20;

var VERSUS_USE_SCENE_WEAPONS = true;

var VERSUS_DEV_SCENE_WEAPONS = {
	'5': {
		'CT': [ 'def:16', 'def:26', 'def:10', 'def:9', 'def:19' ],
		'TERRORIST': [ 'def:2', 'def:49', 'def:7', 'def:9', 'def:28' ]
	},
	'2': {
		'CT': [ 'def:61', 'def:60' ],
		'TERRORIST': [ 'def:2', 'def:7' ]
	}
};


var VERSUS_DEV_WEAPONS = [
	'melee',
	'secondary0', 'secondary1', 'secondary2', 'secondary3', 'secondary4', 'secondary5',
	'rifle0', 'rifle1', 'rifle2', 'rifle3', 'rifle4', 'rifle5',
	'heavy0',
	'grenade0', 'grenade1', 'grenade2', 'grenade3', 'grenade4', 'grenade5',
	'equipment0', 'equipment1', 'equipment2', 'equipment3', 'equipment4', 'equipment5',

	// Pistols
	'def:1', 'def:2', 'def:3', 'def:4', 'def:30', 'def:32', 'def:36', 'def:61', 'def:63', 'def:64',
	// Rifles
	'def:7', 'def:8', 'def:9', 'def:10', 'def:11', 'def:13', 'def:16', 'def:38', 'def:39', 'def:40', 'def:60',
	// SMGs
	'def:17', 'def:19', 'def:23', 'def:24', 'def:26', 'def:33', 'def:34',
	// Shotguns & Machine Guns
	'def:14', 'def:25', 'def:27', 'def:28', 'def:29', 'def:35',
	// Grenades & Equipment
	'def:43', 'def:44', 'def:45', 'def:46', 'def:47', 'def:48', 'def:49', 'def:31',
	// Knives
	'def:42', 'def:59', 'def:500', 'def:503', 'def:505', 'def:506', 'def:507', 'def:508', 'def:509',
	'def:512', 'def:514', 'def:515', 'def:516', 'def:517', 'def:518', 'def:519', 'def:520', 'def:521', 'def:522', 'def:523'
];
var VERSUS_DEV_DEFAULT_WEAPON = 'rifle0';
var VERSUS_DEV_DURATION = 999999999;

var Versus = ( function()
{
	var _m_mockData;

	var _m_totalTime;

	var _m_bInitialized = false;

	var _m_cP;

	var _m_elMyTeam;
	var _m_elPreviewPanel_MyTeam;
	var _m_elPreviewPanel_EnemyTeam;
	var _m_elWipe;
	var _m_elContentRoot;
	var _m_elMovie;

	var _m_sTeamName;
	var _m_oPlayersData;
	var _m_oScene;

	var _m_devData = null;
	var _m_devTeam = null;
	var _m_devDuration = 0;
	var _m_devWeapons = [];
	var _m_devLabels = [];
	var _m_elDevOverlay = null;
	var _m_bDevInfinite = false;
	var _m_overrideGlovesItemId = '';
	var _m_devLastSource = '';

	var _m_elRoot = $.GetContextPanel();

	function _Log ( msg )
	{
		$.Msg( '[PanoramaScript] ' + msg );
	}

	function _Fail ( msg )
	{
		_Log( msg );
		_m_bInitialized = false;
		_m_bDevInfinite = false;
		_DevCleanup();
		return false;
	}

	function _TeamLower ( team )
	{
		return ( team === 'TERRORIST' ) ? 't' : 'ct';
	}

	function _SetGlovesItemId ( itemId )
	{
		_m_overrideGlovesItemId = ( itemId && String( itemId ) !== '0' ) ? String( itemId ) : '';
	}

	function _ResolveGlovesItemId ( team )
	{
		if ( _m_overrideGlovesItemId )
			return _m_overrideGlovesItemId;

		try
		{
			if ( typeof oSettings !== 'undefined' && oSettings && oSettings.glovesItemId && String( oSettings.glovesItemId ) !== '0' )
				return String( oSettings.glovesItemId );
		}
		catch ( e ) {}

		// The loadout slot for gloves is 'clothing_hands'. ('clothing' is the slot type InventoryAPI.GetSlot()
		// reports for a glove item; asking the loadout for it always returns 0, so no gloves were ever found.)
		var glovesSlots = [ 'clothing_hands', 'clothing' ];
		for ( var gs = 0; gs < glovesSlots.length; ++gs )
		{
			try
			{
				var slotGloves = LoadoutAPI.GetItemID( _TeamLower( team ), glovesSlots[ gs ] );
				if ( slotGloves && String( slotGloves ) !== '0' )
					return String( slotGloves );
			}
			catch ( e ) {}
		}

		return '';
	}

	function _EquipGlovesOnPanel ( elPanel, team )
	{
		var glovesId = _ResolveGlovesItemId( team );
		if ( glovesId )
		{
			try
			{
				elPanel.EquipPlayerWithItem( glovesId );
			}
			catch ( e )
			{
				_Log( 'could not equip gloves "' + glovesId + '": ' + e );
			}
		}
	}

	function _Init ( mockdata, duration )
	{
		if ( _m_bInitialized )
		{
			_Log( 'already running, ignoring' );
			return false;
		}

		if ( _m_devData && _m_bDevInfinite )
		{
			_m_totalTime = 999999999;
		}
		else if ( _m_devData && _m_devDuration > 0 )
		{
			_m_totalTime = _m_devDuration;
		}
		else if ( VERSUS_DURATION > 0 )
		{
			_m_totalTime = VERSUS_DURATION;
		}
		else if ( duration > 0 )
		{
			_m_totalTime = duration;
		}
		else
		{
			var delay = Number( GameInterfaceAPI.GetSettingString( "sv_warmup_to_freezetime_delay" ) );
			if ( !( delay > 0 ) )
				delay = VERSUS_FALLBACK_DELAY;
			_m_totalTime = delay + 0.5;
		}

		if ( _m_elRoot.id == "Versus" || _m_elRoot.id == "LayoutPanel_CSGOVersus" )
		{
			_m_cP = _m_elRoot;

			_m_bInitialized = true;
		}
		else
			return _Fail( 'unexpected root panel "' + _m_elRoot.id + '"' );

		if ( !_SelectScene() )
			return _Fail( 'no usable match data or character scene' );

		if ( _m_devData )
		{
			_m_sTeamName = _m_devTeam;
		}
		else
		{
			_m_sTeamName = MockAdapter.GetPlayerTeamName( MockAdapter.GetLocalPlayerXuid() );
			if ( _m_sTeamName !== 'TERRORIST' && _m_sTeamName !== 'CT' )
				_m_sTeamName = 'CT';	// spectator / HLTV: show the CT lineup
		}

		_m_elContentRoot = _m_cP.FindChildTraverse( "id-vs-content-container" );
		if ( !_m_elContentRoot )
			return _Fail( 'id-vs-content-container not found (versus.xml layout?)' );

		_m_elContentRoot.RemoveAndDeleteChildren();

		_m_elMyTeam = $.CreatePanel( "Panel", _m_elContentRoot, 'versus-team--MyTeam' );
		_m_elMyTeam.BLoadLayoutSnippet( 'snippet-vs-team' );

		_m_elPreviewPanel_MyTeam = _m_elMyTeam.FindChildTraverse( "id-charlineup__characters" );
		_m_elPreviewPanel_MyTeam.SetScene( "resource/ui/econ/VersusCharactersMine.res", 'models/player/custom_player/legacy/ctm_sas.mdl', false );

		_m_elPreviewPanel_MyTeam.CreateSceneContexts( _m_oScene[ 'numModels' ] + 1 );

		_m_elWipe = $.CreatePanel( "Panel", _m_elContentRoot, 'versus-wipe' );

		_m_elMovie = _m_cP.FindChildTraverse( "id-vs-movie" );

		_m_elMyTeam.AddClass( _m_sTeamName );
		var sTeamTitle = '';
		try { sTeamTitle = MockAdapter.GetTeamClanName( _m_sTeamName ); } catch ( e ) {}
		if ( !sTeamTitle && _m_devData )
			sTeamTitle = _m_sTeamName;
		_m_elMyTeam.SetDialogVariable( "teamname", sTeamTitle );

		return true;
	}

	function _SceneExists ( n )
	{
		return !!$.LoadKeyValuesFile( 'resource/characterscenes/' + n + '.res', 'MOD' );
	}

	function _PickScene ( teamSize )
	{
		var tries = [ teamSize, 5, 4, 3, 2, 1 ];
		for ( var i = 0; i < tries.length; ++i )
		{
			if ( tries[ i ] >= 1 && _SceneExists( tries[ i ] ) )
				return String( tries[ i ] );
		}
		return null;
	}

	function _BuildMatchData ()
	{
		var localXuid = String( GameStateAPI.GetLocalPlayerXuid() );
		var localTeam = Number( GameStateAPI.GetPlayerTeamNumber( localXuid ) );
		if ( localTeam !== 2 && localTeam !== 3 )
			localTeam = 3;

		var players = [];

		for ( var i = 1; i <= 64; ++i )
		{
			var xuid = GameStateAPI.GetPlayerXuidStringFromEntIndex( i );
			if ( !xuid )
				continue;

			var teamnumber = Number( GameStateAPI.GetPlayerTeamNumber( xuid ) );
			if ( teamnumber !== 2 && teamnumber !== 3 )
				continue;

			var name = GameStateAPI.GetPlayerName( xuid );
			if ( !name )
				continue;

			var isLocal = String( xuid ) === localXuid;
			var items = [];

			var charItem = GameStateAPI.GetPlayerCharacterItemID( xuid );
			if ( charItem && String( charItem ) !== '0' )
				items.push( { itemid: String( charItem ), stickers: [] } );

			// The only per-player weapon data this client exposes is the weapon the player is holding right now.
			// It goes into the pool _FindPlayerItemByDefIndex searches, so a held weapon keeps its real skin.
			var activeWpn = GameStateAPI.GetPlayerActiveWeaponItemId( xuid );
			if ( activeWpn && String( activeWpn ) !== '0' )
				items.push( { itemid: String( activeWpn ), stickers: [] } );

			_Log( 'player ' + name + ( isLocal ? ' (you)' : '' ) + ': character ' + ( charItem || 'none' ) +
				', holding ' + ( activeWpn || 'nothing' ) + ( activeWpn ? ' (def ' + _GetDefIndex( String( activeWpn ) ) + ')' : '' ) );

			if ( isLocal )
			{
				var glovesId = _ResolveGlovesItemId( teamnumber === 2 ? 'TERRORIST' : 'CT' );
				if ( glovesId )
					items.push( { itemid: glovesId, stickers: [] } );
			}

			players.push( {
				entindex: i,
				xuid: String( xuid ),
				name: name,
				teamnumber: teamnumber,
				items: items,
				model: GameStateAPI.GetPlayerModel( xuid ),
				islocal: isLocal
			} );
		}

		if ( !players.length )
			return null;

		players.sort( function ( a, b ) { return ( b.islocal ? 1 : 0 ) - ( a.islocal ? 1 : 0 ); } );

		var teamSize = players.filter( function ( p ) { return p.teamnumber === localTeam; } ).length;
		var scene = _PickScene( teamSize );
		if ( !scene )
			return null;

		return { scene: scene, allplayerdata: players };
	}

	// The server sends every player's items in a CCSUsrMsg_EndOfMatchAllPlayersData message (allplayerdata[].items,
	// plus a scene number); client.dll keeps the last one and GetAllPlayersMatchDataJSO() converts it. That is how the
	// end of match screen knows other players' characters, gloves and weapons. Normal servers only send it at match end.
	function _NormalizeServerData ( o )
	{
		var localXuid = '';
		try { localXuid = String( GameStateAPI.GetLocalPlayerXuid() ); } catch ( e ) {}

		var localTeam = 3;
		for ( var i = 0; i < o.allplayerdata.length; ++i )
		{
			var p = o.allplayerdata[ i ];
			if ( !Array.isArray( p.items ) )
				p.items = [];
			p.islocal = ( String( p.xuid ) === localXuid );
			if ( p.islocal && ( p.teamnumber === 2 || p.teamnumber === 3 ) )
				localTeam = p.teamnumber;
		}

		o.allplayerdata.sort( function ( a, b ) { return ( b.islocal ? 1 : 0 ) - ( a.islocal ? 1 : 0 ); } );

		var teamSize = o.allplayerdata.filter( function ( p ) { return p.teamnumber === localTeam; } ).length;
		if ( !o.scene || !_SceneExists( o.scene ) )
			o.scene = _PickScene( teamSize );
		else
			o.scene = String( o.scene );

		o.fromServer = true;

		for ( var j = 0; j < o.allplayerdata.length; ++j )
		{
			var q = o.allplayerdata[ j ];
			var defs = q.items.map( function ( it )
			{
				var d = Number( it.defindex ) || _GetDefIndex( String( it.itemid ) );
				return d + ( InventoryAPI.GetSlot( it.itemid ) ? '' : '?' );
			} );
			_Log( 'server data: ' + q.name + ( q.islocal ? ' (you)' : '' ) + ' team ' + q.teamnumber + ', items by def [' + defs.join( ',' ) + ']' );
		}

		return o;
	}

	// The GC (cs2go_gc) shares everyone's equipped items as soon as they connect, in the same message the game server only sends
	// once a match is over. It only carries xuid + items (no teams, no scene), so the roster still comes from what the client can
	// see and the items are merged in by xuid. questid is not a quest here: it is a bit mask of the teams an item is equipped for
	// (1 << class: 2 = T, 3 = CT, 0 = any team); a real server message has 0 there.
	function _ItemForTeam ( it, teamnumber )
	{
		var mask = Number( it.questid ) || 0;
		if ( !mask )
			return true;
		return ( mask & 1 ) !== 0 || ( mask & ( 1 << teamnumber ) ) !== 0;
	}

	// other players' items are not in this client's inventory, so GetSlot / GetModelPlayer can't be asked about them. A faux item
	// made from the definition and paint index has the same slot and model, and still shows the skin.
	function _ResolveSharedItemId ( it )
	{
		var id = ( it.itemid && String( it.itemid ) !== '0' ) ? String( it.itemid ) : '';
		var known = false;
		try { known = !!( id && InventoryAPI.GetSlot( id ) ); } catch ( e ) {}
		if ( known )
			return id;

		try
		{
			var faux = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex( Number( it.defindex ), Number( it.paintindex ) || 0 );
			if ( faux && String( faux ) !== '0' )
				return String( faux );
		}
		catch ( e ) {}

		return id;
	}

	function _MergeSharedLoadouts ( data, shared )
	{
		var byXuid = {};
		shared.allplayerdata.forEach( function ( p ) { byXuid[ String( p.xuid ) ] = p; } );

		var total = 0;
		data.allplayerdata.forEach( function ( p )
		{
			// you: the local loadout is read directly, see _AddCharacter
			if ( p.islocal )
				return;

			var sp = byXuid[ String( p.xuid ) ];
			if ( !sp || !Array.isArray( sp.items ) )
			{
				_Log( 'shared loadout: nothing for ' + p.name + ' (' + p.xuid + ')' );
				return;
			}

			var n = 0;
			sp.items.forEach( function ( it )
			{
				if ( !_ItemForTeam( it, p.teamnumber ) )
					return;

				var id = _ResolveSharedItemId( it );
				if ( !id || id === '0' )
					return;

				p.items.push( { itemid: id, defindex: Number( it.defindex ), paintindex: Number( it.paintindex ) || 0, stickers: [] } );
				++n;
			} );

			total += n;
			_Log( 'shared loadout: ' + p.name + ' team ' + p.teamnumber + ', ' + n + ' of ' + sp.items.length + ' item(s)' );
		} );

		return total;
	}

	function _GetMatchData ()
	{
		if ( _m_devData )
			return _m_devData;

		var shared = null;

		try
		{
			var o = MockAdapter.GetAllPlayersMatchDataJSO();
			if ( o && o.allplayerdata && o.allplayerdata.length )
			{
				var bHasTeams = o.allplayerdata.some( function ( p ) { return p.teamnumber === 2 || p.teamnumber === 3; } );
				if ( bHasTeams )
				{
					// the game server's own message, complete
					_Log( 'server data: ' + o.allplayerdata.length + ' players, scene ' + ( o.scene || 'none' ) );
					var oNorm = _NormalizeServerData( o );
					if ( oNorm.scene )
						return oNorm;
				}
				else
				{
					// only xuid + items, shared by the GC
					_Log( 'shared loadouts: ' + o.allplayerdata.length + ' players' );
					shared = o;
				}
			}
			else
			{
				_Log( 'server data: none (no end of match message and no loadouts from the GC), using what the client can see' );
			}
		}
		catch ( e )
		{
			_Log( 'native GetAllPlayersMatchDataJSO threw: ' + e );
		}

		try
		{
			var data = _BuildMatchData();
			if ( data && shared )
			{
				var merged = _MergeSharedLoadouts( data, shared );
				if ( merged > 0 )
					data.fromServer = true;	// lets _AddCharacter equip other players' gloves
			}
			return data;
		}
		catch ( e )
		{
			_Log( 'building match data failed: ' + e );
			return null;
		}
	}

	function _SelectScene ()
	{
		_m_oPlayersData = _GetMatchData();
		if ( !_m_oPlayersData || !_m_oPlayersData.scene ||
			!_m_oPlayersData.allplayerdata || !_m_oPlayersData.allplayerdata.length )
			return false;

		_m_oScene = $.LoadKeyValuesFile( 'resource/characterscenes/' + _m_oPlayersData.scene + '.res', 'MOD' );
		if ( !_m_oScene )
			return false;

		var numModelsCT = 0;
		if ( 'CT' in _m_oScene )
		{
			while ( '' + numModelsCT in _m_oScene[ 'CT' ] )
				++numModelsCT;
		}
		var numModelsT = 0;
		if ( 'TERRORIST' in _m_oScene )
		{
			while ( '' + numModelsT in _m_oScene[ 'TERRORIST' ] )
				++numModelsT;
		}

		var numModelsMax = ( numModelsCT > numModelsT ) ? numModelsCT : numModelsT;
		if ( numModelsMax <= 0 )
			return false;
		if ( numModelsCT != numModelsT )
			return false;

		_m_oScene.players = {};
		_m_oScene.players.TERRORIST = [];
		_m_oScene.players.CT = [];
		for ( var j = 0; j < _m_oPlayersData.allplayerdata.length; ++j )
		{
			var teamnameForPlayer = null;
			switch ( _m_oPlayersData.allplayerdata[ j ].teamnumber )
			{
				case 2: teamnameForPlayer = 'TERRORIST'; break;
				case 3: teamnameForPlayer = 'CT'; break;
			}
			if ( teamnameForPlayer )
			{
				_m_oScene.players[ teamnameForPlayer ].push( _m_oPlayersData.allplayerdata[ j ] );
			}
		}

		_m_oScene[ 'numModels' ] = numModelsMax;
		return true;
	}

	function _FindPlayerItemByDefIndex ( playerData, defIndex )
	{
		var targetDef = Number( defIndex );
		if ( !( targetDef > 0 ) || !playerData || !Array.isArray( playerData.items ) )
			return '';

		for ( var i = 0; i < playerData.items.length; ++i )
		{
			var entry = playerData.items[ i ];
			var itemId = entry && entry.itemid ? String( entry.itemid ) : '';
			if ( !itemId || itemId === '0' )
				continue;

			if ( Number( entry.defindex ) === targetDef || _GetDefIndex( itemId ) === targetDef )
				return itemId;
		}

		return '';
	}

	function _ResolveSceneWeaponForPlayer ( playerData, team, sceneToken, bIsLocal )
	{
		if ( !sceneToken )
			return '';

		if ( bIsLocal )
			return _DevResolveItem( team, sceneToken );

		if ( String( sceneToken ).indexOf( 'def:' ) === 0 )
		{
			var defIndex = Number( String( sceneToken ).substring( 4 ) );
			var ownItemId = _FindPlayerItemByDefIndex( playerData, defIndex );
			if ( ownItemId )
				return ownItemId;

			try
			{
				var fauxId = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex( defIndex, 0 );
				return ( fauxId && String( fauxId ) !== '0' ) ? String( fauxId ) : '';
			}
			catch ( e )
			{
				return '';
			}
		}

		return '';
	}

	function _AddCharacter ( n, team )
	{
		var arrAnimData = _m_oScene[ team ];
		var elPanel = _m_elPreviewPanel_MyTeam;
		var elTeamPanel = _m_elMyTeam;

		if ( n >= _m_oScene.players[ team ].length )
			return false;

		var thisPlayer = _m_oScene.players[ team ][ n ];
		var xuid = thisPlayer.xuid;
		var bIsLocal = Boolean( thisPlayer.islocal );

		elPanel.SetActiveSceneContext( n );

		// SetPlayerModel resets whatever the model was wearing, gloves included, so the model goes first and the gloves after it.
		var bHasCharacter = false;
		var arrClothing = [];
		for ( var idxItem = 0; idxItem < thisPlayer.items.length; ++idxItem )
		{
			var ullItemID = thisPlayer.items[ idxItem ].itemid;
			if ( !ullItemID ) continue;
			var strItemSlot = InventoryAPI.GetSlot( ullItemID );
			if ( !strItemSlot ) continue;

			if ( strItemSlot === 'customplayer' )
			{
				elPanel.SetPlayerModel( ItemInfo.GetModelPlayer( ullItemID ) );
				bHasCharacter = true;
			}
			else if ( ( bIsLocal || _m_oPlayersData.fromServer ) && strItemSlot === 'clothing' )
			{
				arrClothing.push( ullItemID );
			}
		}

		if ( !bHasCharacter && thisPlayer.model )
			elPanel.SetPlayerModel( thisPlayer.model );

		for ( var idxCloth = 0; idxCloth < arrClothing.length; ++idxCloth )
		{
			elPanel.EquipPlayerWithItem( arrClothing[ idxCloth ] );
			_Log( 'gloves for ' + thisPlayer.name + ': item ' + arrClothing[ idxCloth ] );
		}

		if ( !bIsLocal && _m_oPlayersData.fromServer && !arrClothing.length )
			_Log( 'no gloves resolved for ' + thisPlayer.name );

		if ( bIsLocal )
			_EquipGlovesOnPanel( elPanel, team );

		if ( VERSUS_USE_SCENE_WEAPONS )
		{
			var presetWeapons = _GetHardcodedWeaponsForSceneTeam( _m_oPlayersData.scene, team );
			var sceneToken = ( presetWeapons && presetWeapons[ n ] ) ? presetWeapons[ n ] : '';
			var sceneWpnId = _ResolveSceneWeaponForPlayer( thisPlayer, team, sceneToken, bIsLocal );
			if ( sceneWpnId )
				elPanel.EquipPlayerWithItem( sceneWpnId );
		}

		elPanel.PlaySequence( arrAnimData[ n ].sequence, true );

		var elIdentityContainer = elTeamPanel.FindChildTraverse( "id-vs-identity-container" );

		var elIdentity = $.CreatePanel( "Panel", elIdentityContainer, 'id-identity-' + team + "-" + n );
		elIdentity.BLoadLayoutSnippet( 'snippet-vs-identity' );

		elIdentity.SetDialogVariable( "player_name", thisPlayer.name );

		var elAvatarImage = elIdentity.FindChildTraverse( "id-player__avatar" );
		if ( elAvatarImage )
		{
			if ( MockAdapter.IsXuidValid( xuid ) )
			{
				elAvatarImage.steamid = xuid;
			}
			else
			{
				elAvatarImage.SetDefaultImage( "file://{images}/icons/scoreboard/avatar-" + team + ".png" );
			}

			var teamColor = ( thisPlayer.playercolor === undefined ) ? '' : GameStateAPI.GetPlayerColor( '#' + thisPlayer.playercolor );
			if ( teamColor )
			{
				elAvatarImage.style.borderColor = teamColor;
				elAvatarImage.style.borderWidth = "1px";
				elAvatarImage.style.borderStyle = "solid";
			}
		}
	}

	function _AddScene ( n, team, mdlName )
	{
		var elPanel = team == 'enemy' ? _m_elPreviewPanel_EnemyTeam : _m_elPreviewPanel_MyTeam;

		elPanel.SetActiveSceneContext( n );
		elPanel.SetSceneModel( mdlName );
	}

	function _AspectRatioTest ( returnThisIf4x3, returnThisIf16x9, returnThisIf16x10 )
	{
		if ( $.GetContextPanel().BAscendantHasClass( 'AspectRatio4x3' ) )
		{
			return returnThisIf4x3;
		}
		else if ( $.GetContextPanel().BAscendantHasClass( 'AspectRatio16x9' ) )
		{
			return returnThisIf16x9;
		}
		else if ( $.GetContextPanel().BAscendantHasClass( 'AspectRatio16x10' ) )
		{
			return returnThisIf16x10;
		}
	}

	function _ShowInternal ( mockdata, duration )
	{
		if ( !_Init( mockdata, duration ) )
			return false;

		var isDevMock = Boolean( _m_devData );
		var effectiveTotalTime = isDevMock ? 10 : _m_totalTime;

		_Log( 'start, length ' + ( isDevMock ? 'infinite (dev)' : _m_totalTime + 's' ) );
		_m_cP.visible = true;

		if ( VERSUS_SOUND )
		{
			_Log( 'sound: ' + VERSUS_SOUND );
			$.DispatchEvent( 'PlaySoundEffect', VERSUS_SOUND, 'MOUSE' );
		}

		_m_elMovie.SetMovie( "file://{resources}/videos/vs_bg.webm" );

		for ( var i = 0; i < _m_oScene[ 'numModels' ]; i++ )
		{
			_AddCharacter( i, _m_sTeamName );
		}
		_AddScene( _m_oScene[ 'numModels' ], 'mine', "models/weapons/pedestal_team01.mdl" );

		if ( isDevMock )
		{
			try
			{
				for ( var d = 0; d < _m_oScene[ 'numModels' ]; ++d )
					_DevApplyWeapon( d, true );
				_DevBuildOverlay();
			}
			catch ( e )
			{
				_Log( 'dev setup failed: ' + e );
			}
		}

		_m_cP.style.animationDuration = effectiveTotalTime + 's';
		_m_cP.AddClass( 'vs-show' );

		_m_elPreviewPanel_MyTeam.SetCameraPreset( 1, false );

		var teamFadeInDuration = 0.6;
		var teamFadeOutDuration = 0.6;

		var wipeDuration = 0.1;

		_m_elWipe.style.animationDuration = wipeDuration + 's';
		_m_elWipe.TriggerClass( 'play' );

		$.Schedule( wipeDuration / 2, function ()
		{
			_m_elPreviewPanel_MyTeam.AddClass( 'fade-in' );
			_m_elPreviewPanel_MyTeam.style.animationDuration = teamFadeInDuration + 's';

			_m_elPreviewPanel_MyTeam.SetTimedCameraPreset( 2, teamFadeInDuration );
		} );

		var currentTime = teamFadeInDuration;

		$.Schedule( currentTime, function ( cTime )
		{
			var timeRemaining = Math.max( 1, effectiveTotalTime - cTime );

			_m_elPreviewPanel_MyTeam.SetTimedCameraPreset( 3, timeRemaining );

			_m_elPreviewPanel_MyTeam.SetFlashlightRotation( 1, 0, -1 );
		}.bind( undefined, currentTime ) );

		$.Schedule( currentTime, function ( cTime )
		{
			var timeRemaining = Math.max( 1, effectiveTotalTime - cTime );

			var elIdentityContainer = _m_elMyTeam.FindChildTraverse( "id-vs-identity-container" );

			var arrIdPanels = elIdentityContainer.Children();

			arrIdPanels.forEach( function ( panel, index )
			{
				$.Schedule( index * 0.75, function ( panel )
				{
					var prevPosY = NaN;
					if ( index > 0 )
					{
						var prevPosString = arrIdPanels[ index - 1 ].style.position;
						if ( typeof prevPosString === 'string' && prevPosString.indexOf( 'px' ) !== -1 )
						{
							var parts = prevPosString.split( ' ' );
							if ( parts.length >= 2 )
								prevPosY = Number( parts[ 1 ].split( 'px' )[ 0 ] );
						}
					}

					_m_elPreviewPanel_MyTeam.SetActiveSceneContext( index );
					var PanelPos = _m_elPreviewPanel_MyTeam.GetBonePositionInPanelSpace( 'head_0' );
					if ( !PanelPos || !isFinite( Number( PanelPos.x ) ) || !isFinite( Number( PanelPos.y ) ) )
						return;

					var posX = Number( PanelPos.x );
					var posY = Number( PanelPos.y ) - 100;

					if ( isFinite( prevPosY ) && Math.abs( posY - prevPosY ) < 70 )
					{
						posY -= 50;
					}

					panel.style.position = posX + "px " + posY + "px 0px";
					panel.AddClass( 'fade-in' );
				}.bind( undefined, panel ) );
			} );

			$.Schedule( 0, function ()
			{
				var elMyTeamName = _m_elMyTeam.FindChildTraverse( 'id-charlineup__characters__teamname' );
				elMyTeamName.AddClass( 'fade-in' );
				elMyTeamName.style.animationDuration = 3 + 's';
			} );

			elIdentityContainer.style.transitionDuration = timeRemaining + 's';
			elIdentityContainer.AddClass( 'drift' );
		}.bind( undefined, currentTime ) );

		if ( !isDevMock )
		{
			currentTime = _m_totalTime - teamFadeOutDuration;

			$.Schedule( currentTime, function ( cTime )
			{
				var timeRemaining = _m_totalTime - ( cTime );

				var elIdentityContainer = _m_elMyTeam.FindChildTraverse( "id-vs-identity-container" );
				elIdentityContainer.Children().forEach( function ( panel, index )
				{
					panel.AddClass( 'hide' );
				} );

				_m_elPreviewPanel_MyTeam.SetTimedCameraPreset( 4, timeRemaining );
			}.bind( undefined, currentTime ) );

			$.Schedule( _m_totalTime - ( wipeDuration / 2 ), function ()
			{
				_m_elWipe.TriggerClass( 'play' );
			} );

			$.Schedule( _m_totalTime, function ()
			{
				_m_cP.RemoveClass( 'vs-show' );
				_m_elMovie.SetMovie( "" );

				_m_elContentRoot.RemoveAndDeleteChildren();
				if ( _m_elRoot.id == "Versus" )
					_m_cP.visible = false;

				_Log( 'finished' );

				_DevCleanup();
				_m_bInitialized = false;

				if ( _m_elRoot.id == "LayoutPanel_CSGOVersus" )
				{
					_m_elRoot.AddClass( "vs_show_hold" );
				}
			} );
		}

		return true;
	}

	function _DevCleanup ()
	{
		if ( _m_elDevOverlay )
		{
			try { _m_elDevOverlay.DeleteAsync( 0 ); } catch ( e ) {}
			_m_elDevOverlay = null;
		}
		_m_devData = null;
		_m_devTeam = null;
		_m_devDuration = 0;
		_m_devWeapons = [];
		_m_devLabels = [];
		_m_bDevInfinite = false;
	}

	function _DevClose ()
	{
		if ( !_m_bInitialized )
			return;

		try
		{
			_m_cP.RemoveClass( 'vs-show' );
			if ( _m_elMovie )
				_m_elMovie.SetMovie( "" );
			if ( _m_elContentRoot )
				_m_elContentRoot.RemoveAndDeleteChildren();
			if ( _m_elRoot.id == "Versus" )
				_m_cP.visible = false;
		}
		catch ( e )
		{
			_Log( 'dev close error: ' + e );
		}

		_DevCleanup();
		_m_bInitialized = false;
		_Log( 'dev: closed' );
	}

	// Every loadout slot that can hold a weapon / knife / grenade / C4. The old list was missing smg0-5 and
	// heavy1-5, so SMGs and heavy weapons (Bizon, P90, Negev ...) never matched and fell back to a plain item.
	var k_LoadoutWeaponSlots = [
		'melee', 'c4',
		'secondary0', 'secondary1', 'secondary2', 'secondary3', 'secondary4', 'secondary5',
		'smg0', 'smg1', 'smg2', 'smg3', 'smg4', 'smg5',
		'rifle0', 'rifle1', 'rifle2', 'rifle3', 'rifle4', 'rifle5',
		'heavy0', 'heavy1', 'heavy2', 'heavy3', 'heavy4', 'heavy5',
		'grenade0', 'grenade1', 'grenade2', 'grenade3', 'grenade4', 'grenade5',
		'equipment0', 'equipment1', 'equipment2', 'equipment3', 'equipment4', 'equipment5'
	];

	// InventoryAPI.GetItemDefinitionIndex is the call client.dll registers; ItemInfo.GetDefinitionIndex is only a
	// JS helper that may not exist, in which case every definition index read as 0 and nothing ever matched.
	function _GetDefIndex ( itemId )
	{
		try
		{
			var d = Number( InventoryAPI.GetItemDefinitionIndex( itemId ) );
			if ( d > 0 )
				return d;
		}
		catch ( e ) {}

		try
		{
			if ( typeof ItemInfo !== 'undefined' && typeof ItemInfo.GetDefinitionIndex === 'function' )
				return Number( ItemInfo.GetDefinitionIndex( itemId ) );
		}
		catch ( e ) {}

		return 0;
	}

	// The item (with its skin) you have equipped in your loadout for this weapon. The shown team is searched first;
	// a weapon only one side can use (AK-47, M4A4 ...) is equipped under the other team's loadout, so that is checked too.
	function _FindEquippedItemByDefIndex ( team, defIndex )
	{
		var targetDef = Number( defIndex );
		if ( !( targetDef > 0 ) )
			return '';

		var sFirst = _TeamLower( team );
		var teams = [ sFirst, ( sFirst === 'ct' ) ? 't' : 'ct' ];

		for ( var t = 0; t < teams.length; ++t )
		{
			for ( var i = 0; i < k_LoadoutWeaponSlots.length; ++i )
			{
				try
				{
					var itemId = LoadoutAPI.GetItemID( teams[ t ], k_LoadoutWeaponSlots[ i ] );
					if ( !itemId || String( itemId ) === '0' )
						continue;

					if ( _GetDefIndex( itemId ) === targetDef )
						return String( itemId );
				}
				catch ( e ) {}
			}
		}

		return '';
	}

	function _DevResolveItem ( team, token )
	{
		try
		{
			if ( !token )
				return '';

			if ( token.indexOf( 'def:' ) === 0 )
			{
				var defIndex = Number( token.substring( 4 ) );
				var equippedId = _FindEquippedItemByDefIndex( team, defIndex );
				if ( equippedId )
				{
					_m_devLastSource = 'from your loadout';
					return equippedId;
				}

				var fauxId = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex( defIndex, 0 );
				_m_devLastSource = 'plain, not equipped in your loadout';
				return ( fauxId && String( fauxId ) !== '0' ) ? String( fauxId ) : '';
			}

			var id = LoadoutAPI.GetItemID( _TeamLower( team ), token );
			_m_devLastSource = 'loadout slot';
			return ( id && String( id ) !== '0' ) ? String( id ) : '';
		}
		catch ( e )
		{
			_Log( 'dev: could not resolve "' + token + '": ' + e );
			return '';
		}
	}

	function _GetHardcodedWeaponsForSceneTeam ( sceneName, team )
	{
		var sceneMap = VERSUS_DEV_SCENE_WEAPONS[ String( sceneName ) ];
		if ( !sceneMap )
			return null;
		return sceneMap[ team ] || null;
	}

	function _MakeDevData ( team, sceneName )
	{
		var charItem = _DevResolveItem( team, 'customplayer' );
		var glovesItem = _ResolveGlovesItemId( team );
		_Log( 'dev: gloves item ' + ( glovesItem || 'none found' ) );
		var players = [];
		for ( var i = 0; i < 10; ++i )
		{
			var isLocal = ( i === 0 );
			var items = [];
			if ( charItem )
				items.push( { itemid: charItem, stickers: [] } );
			if ( isLocal && glovesItem )
				items.push( { itemid: glovesItem, stickers: [] } );

			players.push( {
				entindex: i + 1,
				xuid: '0',
				name: 'Dev ' + team + ' ' + ( i + 1 ),
				teamnumber: ( team === 'TERRORIST' ) ? 2 : 3,
				items: items,
				islocal: isLocal
			} );
		}
		return { scene: sceneName, allplayerdata: players };
	}

	function _DevSequence ( n )
	{
		return _m_oScene[ _m_sTeamName ][ n ].sequence;
	}

	function _DevRowText ( n, id )
	{
		return 'slot ' + n + '   ' + _DevSequence( n ) + '   ->   ' + _m_devWeapons[ n ] + ( id ? ' (#' + id + ')' : '   (empty)' );
	}

	function _ResetCharacterBase ( n )
	{
		var playerData = ( _m_oScene && _m_oScene.players && _m_oScene.players[ _m_sTeamName ] )
			? _m_oScene.players[ _m_sTeamName ][ n ]
			: null;
		var bIsLocal = Boolean( playerData && playerData.islocal );

		var bHasCharacter = false;
		if ( playerData && playerData.items )
		{
			for ( var idxItem = 0; idxItem < playerData.items.length; ++idxItem )
			{
				var ullItemID = playerData.items[ idxItem ].itemid;
				if ( !ullItemID ) continue;
				var strItemSlot = InventoryAPI.GetSlot( ullItemID );
				if ( !strItemSlot ) continue;

				if ( strItemSlot === 'customplayer' )
				{
					_m_elPreviewPanel_MyTeam.SetPlayerModel( ItemInfo.GetModelPlayer( ullItemID ) );
					bHasCharacter = true;
				}
				else if ( ( bIsLocal || _m_oPlayersData.fromServer ) && strItemSlot === 'clothing' )
				{
					_m_elPreviewPanel_MyTeam.EquipPlayerWithItem( ullItemID );
				}
			}
		}

		if ( !bHasCharacter )
		{
			var fallbackModel = ( playerData && playerData.model )
				? playerData.model
				: ( _m_sTeamName === 'TERRORIST'
					? 'models/player/custom_player/legacy/tm_phoenix.mdl'
					: 'models/player/custom_player/legacy/ctm_sas.mdl' );
			_m_elPreviewPanel_MyTeam.SetPlayerModel( fallbackModel );
		}

		if ( bIsLocal )
			_EquipGlovesOnPanel( _m_elPreviewPanel_MyTeam, _m_sTeamName );
	}

	function _DevApplyWeapon ( n, bResetBase )
	{
		var presetWeapons = _GetHardcodedWeaponsForSceneTeam( _m_oPlayersData.scene, _m_sTeamName );
		var defaultToken = ( presetWeapons && presetWeapons[ n ] ) ? presetWeapons[ n ] : VERSUS_DEV_DEFAULT_WEAPON;
		var token = _m_devWeapons[ n ] || defaultToken;
		_m_devWeapons[ n ] = token;
		var id = _DevResolveItem( _m_sTeamName, token );
		var sSource = _m_devLastSource;

		_m_elPreviewPanel_MyTeam.SetActiveSceneContext( n );

		if ( bResetBase )
			_ResetCharacterBase( n );

		if ( id )
			_m_elPreviewPanel_MyTeam.EquipPlayerWithItem( id );

		_m_elPreviewPanel_MyTeam.PlaySequence( _DevSequence( n ), true );

		if ( _m_devLabels[ n ] )
			_m_devLabels[ n ].text = _DevRowText( n, id );

		_Log( 'dev: slot ' + n + ' sequence "' + _DevSequence( n ) + '" -> ' + token + ( id ? ' (item ' + id + ', ' + sSource + ')' : ' (nothing in that slot)' ) );
	}

	function _DevActive ()
	{
		if ( _m_devData && _m_bInitialized && _m_oScene )
			return true;
		_Log( 'dev: no dev run is active' );
		return false;
	}

	function _DevSetWeapon ( n, token )
	{
		if ( !_DevActive() || n < 0 || n >= _m_oScene[ 'numModels' ] )
			return;
		_m_devWeapons[ n ] = String( token );
		_DevApplyWeapon( n, true );
	}

	function _DevCycle ( n, dir )
	{
		if ( !_DevActive() || n < 0 || n >= _m_oScene[ 'numModels' ] )
			return;

		var list = VERSUS_DEV_WEAPONS;
		var cur = list.indexOf( _m_devWeapons[ n ] );
		var base = ( cur === -1 ) ? ( dir > 0 ? -1 : list.length ) : cur;

		for ( var step = 1; step <= list.length; ++step )
		{
			var idx = ( ( base + dir * step ) % list.length + list.length ) % list.length;
			if ( _DevResolveItem( _m_sTeamName, list[ idx ] ) )
			{
				_m_devWeapons[ n ] = list[ idx ];
				_DevApplyWeapon( n, true );
				return;
			}
		}
		_Log( 'dev: no weapon in VERSUS_DEV_WEAPONS resolves to an item' );
	}

	// prints item definitions, team, sequence name.
	function _DevDump ()
	{
		if ( !_DevActive() )
			return;

		_Log( 'dev: scene ' + _m_oPlayersData.scene + ', team ' + _m_sTeamName );
		for ( var n = 0; n < _m_oScene[ 'numModels' ]; ++n )
		{
			var token = _m_devWeapons[ n ];
			_Log( 'dev:   slot ' + n + '  sequence "' + _DevSequence( n ) + '"  weapon ' + token + '  item ' + ( _DevResolveItem( _m_sTeamName, token ) || 'none' ) );
		}
	}

	function _DevMakeButton ( elParent, id, text, fn )
	{
		var btn = $.CreatePanel( 'Button', elParent, id );
		btn.style.backgroundColor = '#444444ff';
		btn.style.padding = '2px 10px';
		btn.style.marginRight = '4px';

		var lbl = $.CreatePanel( 'Label', btn, id + '-text' );
		lbl.text = text;
		lbl.style.color = '#ffffff';
		lbl.style.fontSize = '16px';

		btn.SetPanelEvent( 'onactivate', fn );
		return btn;
	}

	// overlay at the bottom left
	function _DevBuildOverlay ()
	{
		var elOld = _m_cP.FindChildTraverse( 'versus-dev-overlay' );
		if ( elOld )
			elOld.DeleteAsync( 0 );

		_m_devLabels = [];
		_m_cP.hittestchildren = true;

		var el = $.CreatePanel( 'Panel', _m_cP, 'versus-dev-overlay' );
		el.style.flowChildren = 'down';
		el.style.horizontalAlign = 'left';
		el.style.verticalAlign = 'bottom';
		el.style.marginLeft = '24px';
		el.style.marginBottom = '24px';
		el.style.padding = '10px';
		el.style.backgroundColor = '#000000cc';
		el.hittest = true;
		el.hittestchildren = true;
		_m_elDevOverlay = el;

		var elTitle = $.CreatePanel( 'Label', el, 'versus-dev-title' );
		elTitle.text = 'Versus dev - ' + _m_sTeamName + ', scene ' + _m_oPlayersData.scene + ' (infinite)';
		elTitle.style.color = '#ffffff';
		elTitle.style.fontSize = '20px';
		elTitle.style.marginBottom = '6px';

		for ( var n = 0; n < _m_oScene[ 'numModels' ]; ++n )
		{
			var elRow = $.CreatePanel( 'Panel', el, 'versus-dev-row-' + n );
			elRow.style.flowChildren = 'right';
			elRow.style.marginBottom = '2px';

			_DevMakeButton( elRow, 'versus-dev-prev-' + n, '<', _DevCycle.bind( undefined, n, -1 ) );
			_DevMakeButton( elRow, 'versus-dev-next-' + n, '>', _DevCycle.bind( undefined, n, 1 ) );

			var elLabel = $.CreatePanel( 'Label', elRow, 'versus-dev-label-' + n );
			elLabel.style.color = '#ffffff';
			elLabel.style.fontSize = '16px';
			elLabel.style.marginLeft = '8px';
			elLabel.style.verticalAlign = 'center';
			elLabel.text = _DevRowText( n, _DevResolveItem( _m_sTeamName, _m_devWeapons[ n ] ) );
			_m_devLabels[ n ] = elLabel;
		}

		var elDumpRow = $.CreatePanel( 'Panel', el, 'versus-dev-dump-row' );
		elDumpRow.style.flowChildren = 'right';
		elDumpRow.style.marginTop = '6px';
		_DevMakeButton( elDumpRow, 'versus-dev-dump', 'Dump to console', _DevDump );
		_DevMakeButton( elDumpRow, 'versus-dev-close', 'Close', _DevClose );
	}

	function _ParseVersusPreset ( arg )
	{
		if ( typeof arg !== 'string' )
			return null;

		var m = arg.toLowerCase().match( /^vs(\d+)(ct|t)$/ );
		if ( !m )
			return null;

		return {
			scene: m[ 1 ],
			team: ( m[ 2 ] === 't' ) ? 'TERRORIST' : 'CT'
		};
	}

	function _DevShow ( opts )
	{
		opts = opts || {};

		if ( _m_bInitialized )
		{
			_DevClose();
		}

		if ( opts.glovesItemId )
			_SetGlovesItemId( opts.glovesItemId );

		var team = ( opts.team === 'TERRORIST' || opts.team === 'T' || opts.team === 't' ) ? 'TERRORIST' : 'CT';
		var scene = String( opts.scene || _PickScene( 5 ) || '5' );
		var presetWeapons = _GetHardcodedWeaponsForSceneTeam( scene, team );

		_m_devTeam = team;
		_m_bDevInfinite = !( opts.duration > 0 );
		_m_devDuration = _m_bDevInfinite ? VERSUS_DEV_DURATION : opts.duration;
		_m_devData = _MakeDevData( team, scene );
		_m_devWeapons = [];
		for ( var i = 0; i < 10; ++i )
		{
			if ( opts.weapons && opts.weapons[ i ] )
				_m_devWeapons[ i ] = String( opts.weapons[ i ] );
			else if ( presetWeapons && presetWeapons[ i ] )
				_m_devWeapons[ i ] = String( presetWeapons[ i ] );
			else
				_m_devWeapons[ i ] = VERSUS_DEV_DEFAULT_WEAPON;
		}

		_Log( 'dev: starting ' + team + ', scene ' + scene + ', infinite' );
		return _ShowSafe();
	}

	function _ShowSafe ( duration )
	{
		try
		{
			return _ShowInternal( undefined, duration );
		}
		catch ( e )
		{
			return _Fail( 'Show failed: ' + e );
		}
	}

	function _Show ( mockdata, duration )
	{
		if ( mockdata )
			return _DevShow( ( typeof mockdata === 'object' ) ? mockdata : {} );

		return _ShowSafe( duration );
	}

	// ---- game mode / freeze time -----------------------------------------------------------------------

	function _GetGameModeName ()
	{
		var name = '';
		try { name = String( GameStateAPI.GetGameModeInternalName( false ) ).toLowerCase(); } catch ( e ) {}
		return ( name === 'undefined' || name === 'null' ) ? '' : name;
	}

	function _IsSupportedMode ()
	{
		var name = _GetGameModeName();
		if ( name )
			return VERSUS_ALLOWED_MODES.indexOf( name ) !== -1;

		// No name available: fall back to game_type / game_mode (competitive = 0 / 1, wingman = 0 / 2).
		var t = '', m = '';
		try
		{
			t = String( GameInterfaceAPI.GetSettingString( 'game_type' ) );
			m = String( GameInterfaceAPI.GetSettingString( 'game_mode' ) );
		}
		catch ( e ) {}

		if ( t === '0' && m === '1' )
			return VERSUS_ALLOWED_MODES.indexOf( 'competitive' ) !== -1;
		if ( t === '0' && m === '2' )
			return VERSUS_ALLOWED_MODES.indexOf( 'scrimcomp2v2' ) !== -1;
		return false;
	}

	var _m_sOrigFreezeDelay = null;

	// sv_warmup_to_freezetime_delay is the pause between the end of warmup and the start of freeze time. Matching it
	// to the intro length makes the round wait for the intro instead of counting freeze time down underneath it.
	// It is only changed in the supported modes, and put back to what it was in any other mode.
	function _ApplyFreezeDelay ()
	{
		if ( !VERSUS_DELAY_FREEZETIME || !( VERSUS_DURATION > 0 ) || _m_elRoot.id != "Versus" )
			return;

		var cur = '';
		try { cur = String( GameInterfaceAPI.GetSettingString( 'sv_warmup_to_freezetime_delay' ) ); }
		catch ( e ) { return; }

		var want = '';
		if ( _IsSupportedMode() )
		{
			if ( _m_sOrigFreezeDelay === null )
				_m_sOrigFreezeDelay = cur;
			want = String( Math.min( 20, Math.max( 3, VERSUS_DURATION ) ) );
		}
		else if ( _m_sOrigFreezeDelay !== null )
		{
			want = _m_sOrigFreezeDelay;
			_m_sOrigFreezeDelay = null;
		}
		else
			return;

		if ( Number( cur ) !== Number( want ) )
		{
			_Log( 'sv_warmup_to_freezetime_delay ' + cur + ' -> ' + want + ' (game mode "' + _GetGameModeName() + '")' );
			try { GameInterfaceAPI.ConsoleCommand( 'sv_warmup_to_freezetime_delay ' + want ); }
			catch ( e ) { _Log( 'could not set sv_warmup_to_freezetime_delay: ' + e ); }
		}
	}

	var _m_sOrigFreezetime = null;
	var _m_nFreezeArm = 0;

	function _GetWarmupDelay ()
	{
		var d = 0;
		try { d = Number( GameInterfaceAPI.GetSettingString( 'sv_warmup_to_freezetime_delay' ) ); } catch ( e ) {}
		return ( d > 0 ) ? d : 4;
	}

	function _RestoreFreezetime ()
	{
		if ( _m_sOrigFreezetime === null )
			return;

		var orig = _m_sOrigFreezetime;
		_m_sOrigFreezetime = null;
		_Log( 'mp_freezetime back to ' + orig );
		try { GameInterfaceAPI.ConsoleCommand( 'mp_freezetime ' + orig ); }
		catch ( e ) { _Log( 'could not restore mp_freezetime: ' + e ); }
	}

	// Raise mp_freezetime by the intro length while the match hasn't started yet (see VERSUS_EXTEND_FREEZETIME).
	function _ApplyFreezeExtension ()
	{
		if ( !VERSUS_EXTEND_FREEZETIME || !( VERSUS_DURATION > 0 ) || _m_elRoot.id != "Versus" )
			return;

		if ( !_IsSupportedMode() )
		{
			_RestoreFreezetime();
			return;
		}

		if ( _m_sOrigFreezetime !== null )
			return;

		var cur = '';
		try { cur = String( GameInterfaceAPI.GetSettingString( 'mp_freezetime' ) ); }
		catch ( e ) { return; }
		if ( !( Number( cur ) > 0 ) )
			return;

		var want = String( Number( cur ) + VERSUS_DURATION );
		_m_sOrigFreezetime = cur;
		_Log( 'mp_freezetime ' + cur + ' -> ' + want + ' for the first round (game mode "' + _GetGameModeName() + '")' );
		try { GameInterfaceAPI.ConsoleCommand( 'mp_freezetime ' + want ); }
		catch ( e ) { _m_sOrigFreezetime = null; _Log( 'could not set mp_freezetime: ' + e ); return; }

		var token = ++_m_nFreezeArm;
		$.Schedule( VERSUS_FREEZE_ARM_TIMEOUT, function ()
		{
			if ( token === _m_nFreezeArm && _m_sOrigFreezetime !== null )
			{
				_Log( 'no match start within ' + VERSUS_FREEZE_ARM_TIMEOUT + 's, undoing the freeze time change' );
				_RestoreFreezetime();
			}
		} );
	}

	var _m_bCooldown = false;

	function _Trigger ( source, duration, arg )
	{
		if ( _m_elRoot.id == "LayoutPanel_CSGOVersus" )
		{
			_DevShow( _ParseVersusPreset( arg ) || {} );
			return;
		}

		if ( _m_devData && _m_bInitialized )
			return;

		if ( _m_elRoot.id != "Versus" )
			return;

		if ( !_IsSupportedMode() )
		{
			_Log( 'trigger ignored (' + source + '): game mode "' + _GetGameModeName() + '" is not in VERSUS_ALLOWED_MODES' );
			return;
		}

		if ( _m_bCooldown )
		{
			_Log( 'trigger ignored (' + source + '): cooldown' );
			return;
		}

		_Log( 'trigger: ' + source );

		if ( !_ShowSafe( duration ) )
			return;

		var freeze = 0;
		try { freeze = Number( GameInterfaceAPI.GetSettingString( "mp_freezetime" ) ); } catch ( e ) {}
		if ( !( freeze > 0 ) )
			freeze = VERSUS_FREEZETIME_FALLBACK;

		// The first round's freeze length was fixed when it restarted, which is at the latest one warmup delay after
		// this trigger: put the normal value back after that so later rounds are not longer.
		if ( _m_sOrigFreezetime !== null )
			$.Schedule( Math.max( _GetWarmupDelay(), VERSUS_DURATION ) + 2, _RestoreFreezetime );

		_m_bCooldown = true;
		$.Schedule( _m_totalTime + freeze + VERSUS_COOLDOWN_EXTRA, function ()
		{
			_m_bCooldown = false;
		} );
	}

	return {
		Show: _Show,
		Trigger: _Trigger,
		RootId: function () { return _m_elRoot.id; },
		SetGlovesItemId: _SetGlovesItemId,
		ApplyFreezeDelay: _ApplyFreezeDelay,
		ApplyFreezeExtension: _ApplyFreezeExtension,

		// dev
		DevShow: _DevShow,
		DevClose: _DevClose,
		DevSetWeapon: _DevSetWeapon,
		DevCycle: _DevCycle,
		DevDump: _DevDump,
	}
} )();

( function ()
{
	$.Msg( '[PanoramaScript] script loaded, root panel id "' + Versus.RootId() + '"' );

	$.RegisterForUnhandledEvent( "ShowVersusScreen", function ( arg ) { Versus.Trigger( 'ShowVersusScreen', undefined, arg ); } );

	VERSUS_TRIGGER_EVENTS.forEach( function ( evName )
	{
		$.RegisterForUnhandledEvent( evName, function () { Versus.Trigger( evName ); } );
	} );

	// Freeze time / warmup delay settings: now, and whenever a level starts (the game mode is known by then).
	function ApplyFreezeSettings ()
	{
		Versus.ApplyFreezeDelay();
		Versus.ApplyFreezeExtension();
	}

	ApplyFreezeSettings();
	[ 'GameState_OnLevelLoad', 'GameState_ServerSpawn' ].forEach( function ( evName )
	{
		$.RegisterForUnhandledEvent( evName, function ()
		{
			ApplyFreezeSettings();
			$.Schedule( 1, ApplyFreezeSettings );
		} );
	} );

	if ( VERSUS_DEBUG_DELAY > 0 )
	{
		$.Schedule( VERSUS_DEBUG_DELAY, function () { Versus.Trigger( 'debug delay' ); } );
	}

} )();